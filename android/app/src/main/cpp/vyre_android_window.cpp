#include <jni.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <EGL/egl.h>
#include "vyre_android_platform.h"
#include <cstdint>
#include <string>
#include <dlfcn.h>

#include <mutex>
#include <deque>

namespace {
std::mutex window_mutex;
ANativeWindow* active_window = nullptr;
int surface_width = 0;
int surface_height = 0;
unsigned long surface_generation = 0;

struct NativeInputEvent {
    int kind;
    int code;
    int action;
    jlong timestamp_nanos;
};
std::mutex input_mutex;
std::deque<NativeInputEvent> input_events;
constexpr size_t kMaxInputEvents = 2048;

bool poll_input_locked(NativeInputEvent* event) {
    if (event == nullptr || input_events.empty()) return false;
    *event = input_events.front();
    input_events.pop_front();
    return true;
}

void clear_input_queue() {
    std::lock_guard<std::mutex> lock(input_mutex);
    input_events.clear();
}

void release_window_locked() {
    if (active_window != nullptr) {
        ANativeWindow_release(active_window);
        active_window = nullptr;
    }
    surface_width = 0;
    surface_height = 0;
}
}  // namespace


/**
 * Inspect the already-loaded SDL3 shared object without initializing SDL.
 * This is an ABI/export check only; it deliberately does not claim a window,
 * event loop, renderer, or Minecraft runtime is operational.
 */
extern "C" JNIEXPORT jobject JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeProbeSdl3(
    JNIEnv* env, jobject /* instance */) {
    jclass json_class = env->FindClass("org/json/JSONObject");
    if (json_class == nullptr) return nullptr;
    jmethodID ctor = env->GetMethodID(json_class, "<init>", "()V");
    jmethodID put_boolean = env->GetMethodID(
        json_class, "put", "(Ljava/lang/String;Z)Lorg/json/JSONObject;");
    jmethodID put_string = env->GetMethodID(
        json_class, "put", "(Ljava/lang/String;Ljava/lang/String;)Lorg/json/JSONObject;");
    if (ctor == nullptr || put_boolean == nullptr || put_string == nullptr) return nullptr;
    jobject result = env->NewObject(json_class, ctor);
    if (result == nullptr) return nullptr;

    void* handle = dlopen("libSDL3.so", RTLD_NOW | RTLD_NOLOAD);
    auto put_bool = [&](const char* key, bool value) {
        jstring name = env->NewStringUTF(key);
        if (name == nullptr) return;
        env->CallObjectMethod(result, put_boolean, name, value ? JNI_TRUE : JNI_FALSE);
        env->DeleteLocalRef(name);
    };
    auto put_text = [&](const char* key, const char* value) {
        jstring name = env->NewStringUTF(key);
        jstring text = env->NewStringUTF(value);
        if (name == nullptr || text == nullptr) return;
        env->CallObjectMethod(result, put_string, name, text);
        env->DeleteLocalRef(name);
        env->DeleteLocalRef(text);
    };

    if (handle == nullptr) {
        put_bool("loaded", false);
        put_bool("exportsReady", false);
        put_text("reason", "SDL3 shared object is not visible to the native linker");
        return result;
    }

    using SDLGetVersionFn = int (*)();
    auto get_version_fn = reinterpret_cast<SDLGetVersionFn>(dlsym(handle, "SDL_GetVersion"));
    const bool get_version = get_version_fn != nullptr;
    const int version_code = get_version ? get_version_fn() : 0;
    const int version_major = version_code / 1000000;
    const int version_minor = (version_code / 1000) % 1000;
    const int version_micro = version_code % 1000;
    const bool version_compatible = get_version && version_major == 3;
    const bool init = dlsym(handle, "SDL_Init") != nullptr;
    const bool create_window = dlsym(handle, "SDL_CreateWindow") != nullptr;
    const bool poll_event = dlsym(handle, "SDL_PollEvent") != nullptr;
    const bool destroy_window = dlsym(handle, "SDL_DestroyWindow") != nullptr;
    const bool quit = dlsym(handle, "SDL_Quit") != nullptr;
    const bool android_get_jni_env = dlsym(handle, "SDL_AndroidGetJNIEnv") != nullptr;
    const bool android_get_activity = dlsym(handle, "SDL_AndroidGetActivity") != nullptr;
    const bool required = version_compatible && init && create_window && poll_event && destroy_window && quit && android_get_jni_env && android_get_activity;

    put_bool("loaded", true);
    put_bool("exportsReady", required);
    put_bool("versionCompatible", version_compatible);
    put_text("version", version_code == 0 ? "unknown" : (std::to_string(version_major) + "." + std::to_string(version_minor) + "." + std::to_string(version_micro)).c_str());
    put_bool("SDL_GetVersion", get_version);
    put_bool("SDL_Init", init);
    put_bool("SDL_CreateWindow", create_window);
    put_bool("SDL_PollEvent", poll_event);
    put_bool("SDL_DestroyWindow", destroy_window);
    put_bool("SDL_Quit", quit);
    put_bool("SDL_AndroidGetJNIEnv", android_get_jni_env);
    put_bool("SDL_AndroidGetActivity", android_get_activity);
    put_bool("androidPlatformExportsReady", android_get_jni_env && android_get_activity);
    put_bool("videoDriverStarted", false);
    put_text("reason", required
        ? "SDL3 v3 core exports are present; Android activity/window integration is not yet validated"
        : (!version_compatible ? "SDL_GetVersion did not report SDL major version 3" : (!(android_get_jni_env && android_get_activity) ? "SDL3 Android platform exports are missing" : "One or more required SDL3 core exports are missing")));
    dlclose(handle);
    return result;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeAttachSurface(
    JNIEnv* env, jobject /* instance */, jobject surface) {
    if (surface == nullptr) return JNI_FALSE;

    ANativeWindow* next = ANativeWindow_fromSurface(env, surface);
    if (next == nullptr) return JNI_FALSE;

    // Events from an earlier Surface must never leak into a recreated game window.
    clear_input_queue();
    std::lock_guard<std::mutex> lock(window_mutex);
    release_window_locked();
    active_window = next;  // ANativeWindow_fromSurface returns an owned reference.
    surface_width = ANativeWindow_getWidth(active_window);
    surface_height = ANativeWindow_getHeight(active_window);
    ++surface_generation;
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeResizeSurface(
    JNIEnv* /* env */, jobject /* instance */, jint width, jint height) {
    if (width <= 0 || height <= 0) return JNI_FALSE;

    std::lock_guard<std::mutex> lock(window_mutex);
    if (active_window == nullptr) return JNI_FALSE;

    surface_width = width;
    surface_height = height;
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeDetachSurface(
    JNIEnv* /* env */, jobject /* instance */) {
    {
        std::lock_guard<std::mutex> lock(window_mutex);
        release_window_locked();
    }
    // Drop stale key/button transitions when Android destroys the game Surface.
    clear_input_queue();
}

extern "C" JNIEXPORT void JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeQueueInput(
    JNIEnv* /* env */, jobject /* instance */, jint kind, jint code,
    jint action, jlong timestamp_nanos) {
    if (kind < 1 || kind > 4) return;
    if ((kind == 1 && (code < 32 || code > 348 || action < 0 || action > 1)) ||
        (kind == 2 && (code < 0 || code > 7 || action < 0 || action > 1)) ||
        ((kind == 3 || kind == 4) &&
         (code < -10000000 || code > 10000000 ||
          action < -10000000 || action > 10000000))) return;

    std::lock_guard<std::mutex> lock(input_mutex);
    if (input_events.size() >= kMaxInputEvents) input_events.pop_front();
    input_events.push_back({kind, code, action, timestamp_nanos});
}

extern "C" JNIEXPORT jlongArray JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativePollInput(
    JNIEnv* env, jobject /* instance */) {
    NativeInputEvent event{};
    {
        std::lock_guard<std::mutex> lock(input_mutex);
        if (!poll_input_locked(&event)) return nullptr;
    }

    const jlong values[4] = {
        static_cast<jlong>(event.kind),
        static_cast<jlong>(event.code),
        static_cast<jlong>(event.action),
        event.timestamp_nanos
    };
    jlongArray result = env->NewLongArray(4);
    if (result == nullptr) return nullptr;
    env->SetLongArrayRegion(result, 0, 4, values);
    return result;
}

extern "C" JNIEXPORT jint JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeInputQueueSize(
    JNIEnv* /* env */, jobject /* instance */) {
    std::lock_guard<std::mutex> lock(input_mutex);
    return static_cast<jint>(input_events.size());
}


/** Stable C ABI for VYRE's separately-built Android window/render backends. */
extern "C" ANativeWindow* vyre_android_acquire_native_window() {
    std::lock_guard<std::mutex> lock(window_mutex);
    if (active_window == nullptr) return nullptr;
    ANativeWindow_acquire(active_window);
    return active_window;
}

extern "C" void vyre_android_release_native_window(ANativeWindow* window) {
    if (window != nullptr) ANativeWindow_release(window);
}

extern "C" bool vyre_android_poll_input_event(
    int* kind, int* code, int* action, int64_t* timestamp_nanos) {
    if (kind == nullptr || code == nullptr || action == nullptr || timestamp_nanos == nullptr) return false;
    NativeInputEvent event{};
    {
        std::lock_guard<std::mutex> lock(input_mutex);
        if (!poll_input_locked(&event)) return false;
    }
    *kind = event.kind;
    *code = event.code;
    *action = event.action;
    *timestamp_nanos = static_cast<int64_t>(event.timestamp_nanos);
    return true;
}

extern "C" bool vyre_android_get_surface_size(int* width, int* height, uint64_t* generation) {
    if (width == nullptr || height == nullptr || generation == nullptr) return false;
    std::lock_guard<std::mutex> lock(window_mutex);
    if (active_window == nullptr) return false;
    *width = surface_width;
    *height = surface_height;
    *generation = surface_generation;
    return true;
}

extern "C" JNIEXPORT jlongArray JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeCaptureEglState(
    JNIEnv* env, jobject /* instance */) {
    const EGLDisplay display = eglGetCurrentDisplay();
    const EGLContext context = eglGetCurrentContext();
    const EGLSurface draw = eglGetCurrentSurface(EGL_DRAW);
    const EGLSurface read = eglGetCurrentSurface(EGL_READ);
    if (display == EGL_NO_DISPLAY || context == EGL_NO_CONTEXT ||
        draw == EGL_NO_SURFACE || read == EGL_NO_SURFACE) return nullptr;

    const jlong handles[4] = {
        static_cast<jlong>(reinterpret_cast<uintptr_t>(display)),
        static_cast<jlong>(reinterpret_cast<uintptr_t>(context)),
        static_cast<jlong>(reinterpret_cast<uintptr_t>(draw)),
        static_cast<jlong>(reinterpret_cast<uintptr_t>(read))
    };
    jlongArray result = env->NewLongArray(4);
    if (result == nullptr) return nullptr;
    env->SetLongArrayRegion(result, 0, 4, handles);
    return result;
}

extern "C" JNIEXPORT jlong JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeAcquireSurfaceHandle(
    JNIEnv* /* env */, jobject /* instance */) {
    ANativeWindow* window = vyre_android_acquire_native_window();
    return static_cast<jlong>(reinterpret_cast<uintptr_t>(window));
}

extern "C" JNIEXPORT void JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeReleaseSurfaceHandle(
    JNIEnv* /* env */, jobject /* instance */, jlong handle) {
    auto* window = reinterpret_cast<ANativeWindow*>(static_cast<uintptr_t>(handle));
    vyre_android_release_native_window(window);
}
