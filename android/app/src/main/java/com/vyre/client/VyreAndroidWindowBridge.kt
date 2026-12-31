package com.vyre.client

import android.view.Surface
import org.json.JSONObject

/**
 * VYRE-owned Android native-window handoff.
 *
 * This bridge retains an ANativeWindow reference for the lifetime of the
 * Android Surface. It is a foundation for a future GLFW-compatible backend;
 * it does not itself implement GLFW or make Minecraft launchable.
 */
internal class VyreAndroidWindowBridge {
    private var libraryLoaded = false
    @Volatile private var attached = false
    @Volatile private var width = 0
    @Volatile private var height = 0
    @Volatile private var generation = 0
    @Volatile private var failure: String? = null

    init {
        try {
            System.loadLibrary("vyre_android_window")
            libraryLoaded = true
        } catch (_: UnsatisfiedLinkError) {
            failure = "VYRE Android native-window library is not packaged"
        } catch (_: SecurityException) {
            failure = "VYRE Android native-window library could not be loaded"
        }
    }

    @Synchronized
    fun onSurfaceCreated(surface: Surface) {
        if (!libraryLoaded) return
        try {
            attached = nativeAttachSurface(surface)
            if (attached) {
                generation++
                failure = null
            } else {
                failure = "Android native window could not be attached"
            }
        } catch (_: UnsatisfiedLinkError) {
            attached = false
            failure = "Native-window attach entry point is unavailable"
        }
    }

    @Synchronized
    fun onSurfaceChanged(newWidth: Int, newHeight: Int) {
        width = newWidth.coerceAtLeast(0)
        height = newHeight.coerceAtLeast(0)
        if (!libraryLoaded || !attached) return
        try {
            if (!nativeResizeSurface(width, height)) {
                failure = "Native-window resize failed"
            }
        } catch (_: UnsatisfiedLinkError) {
            failure = "Native-window resize entry point is unavailable"
        }
    }

    @Synchronized
    fun onSurfaceDestroyed() {
        if (libraryLoaded && attached) {
            try {
                nativeDetachSurface()
            } catch (_: UnsatisfiedLinkError) {
                failure = "Native-window detach entry point is unavailable"
            }
        }
        attached = false
        width = 0
        height = 0
    }

    fun diagnostics(): JSONObject = JSONObject()
        .put("libraryLoaded", libraryLoaded)
        .put("surfaceAttached", attached)
        .put("width", width)
        .put("height", height)
        .put("generation", generation)
        .put("nativeWindowReady", libraryLoaded && attached && width > 0 && height > 0)
        .put("glfwReady", false)
        .put("lwjglReady", false)
        .put("failure", failure)

    private external fun nativeAttachSurface(surface: Surface): Boolean
    private external fun nativeResizeSurface(width: Int, height: Int): Boolean
    private external fun nativeDetachSurface()
}
