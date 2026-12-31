#include <jni.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>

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

void release_window_locked() {
    if (active_window != nullptr) {
        ANativeWindow_release(active_window);
        active_window = nullptr;
    }
    surface_width = 0;
    surface_height = 0;
}
}  // namespace

extern "C" JNIEXPORT jboolean JNICALL
Java_com_vyre_client_VyreAndroidWindowBridge_nativeAttachSurface(
    JNIEnv* env, jobject /* instance */, jobject surface) {
    if (surface == nullptr) return JNI_FALSE;

    ANativeWindow* next = ANativeWindow_fromSurface(env, surface);
    if (next == nullptr) return JNI_FALSE;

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
    std::lock_guard<std::mutex> lock(window_mutex);
    release_window_locked();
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
        if (input_events.empty()) return nullptr;
        event = input_events.front();
        input_events.pop_front();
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
