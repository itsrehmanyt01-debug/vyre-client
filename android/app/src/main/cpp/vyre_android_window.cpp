#include <jni.h>
#include <android/native_window.h>
#include <android/native_window_jni.h>

#include <mutex>

namespace {
std::mutex window_mutex;
ANativeWindow* active_window = nullptr;
int surface_width = 0;
int surface_height = 0;
unsigned long surface_generation = 0;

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

    const int result = ANativeWindow_setBuffersGeometry(
        active_window, width, height, 0);
    if (result != 0) return JNI_FALSE;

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
