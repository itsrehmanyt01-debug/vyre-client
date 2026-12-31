#pragma once

#include <android/native_window.h>
#include <stdint.h>

/**
 * VYRE Android platform ABI.
 *
 * A backend must release every acquired ANativeWindow reference. Input events
 * are consumed exactly once from the shared bounded queue. EGL handles are
 * thread/context-owned and must only be captured/used on the GLSurfaceView GL
 * thread; this API does not transfer EGL ownership.
 */
extern "C" {
ANativeWindow* vyre_android_acquire_native_window();
void vyre_android_release_native_window(ANativeWindow* window);
bool vyre_android_poll_input_event(int* kind, int* code, int* action, int64_t* timestamp_nanos);
bool vyre_android_get_surface_size(int* width, int* height, uint64_t* generation);
}
