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
    @Volatile private var eglContextCaptured = false
    @Volatile private var sdl3Probe: JSONObject? = null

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

    /** Pushes normalized GLFW key/mouse events into the native event queue. */
    fun enqueueInput(event: VyreInputEvent) {
        if (!libraryLoaded) return
        if (event.kind == "pointer") {
            enqueuePointerMotion(event.pointerX, event.pointerY)
            return
        }
        val kind = if (event.kind == "mouse") 2 else 1
        val action = if (event.action == "down") 1 else 0
        try {
            nativeQueueInput(kind, event.nativeCode, action, event.eventTimeNanos)
        } catch (_: UnsatisfiedLinkError) {
            failure = "Native input queue entry point is unavailable"
        }
    }

    /** Mouse coordinates are packed as signed thousandths of a pixel in code/action. */
    fun enqueuePointerMotion(x: Float, y: Float) {
        if (!libraryLoaded || !x.isFinite() || !y.isFinite()) return
        val px = (x.coerceIn(-10000f, 10000f) * 1000f).toInt()
        val py = (y.coerceIn(-10000f, 10000f) * 1000f).toInt()
        try { nativeQueueInput(3, px, py, System.nanoTime()) }
        catch (_: UnsatisfiedLinkError) { failure = "Native pointer-motion entry point is unavailable" }
    }

    /** Scroll deltas are packed as signed thousandths in code/action. */
    fun enqueueScroll(horizontal: Float, vertical: Float) {
        if (!libraryLoaded || !horizontal.isFinite() || !vertical.isFinite()) return
        val hx = (horizontal.coerceIn(-1000f, 1000f) * 1000f).toInt()
        val vy = (vertical.coerceIn(-1000f, 1000f) * 1000f).toInt()
        if (hx == 0 && vy == 0) return
        try { nativeQueueInput(4, hx, vy, System.nanoTime()) }
        catch (_: UnsatisfiedLinkError) { failure = "Native scroll entry point is unavailable" }
    }

    /**
     * Captures current EGL handles. Call only from the GLSurfaceView GL thread;
     * handles are valid only while that EGL context remains current.
     */
    fun captureCurrentEglState(): LongArray? {
        if (!libraryLoaded) return null
        return try {
            nativeCaptureEglState().also { eglContextCaptured = it != null }
        } catch (_: UnsatisfiedLinkError) {
            eglContextCaptured = false
            failure = "Native EGL context capture entry point is unavailable"
            null
        }
    }

    /** Acquire/release a separately-owned ANativeWindow reference for native backends. */
    fun acquireNativeWindowHandle(): Long {
        if (!libraryLoaded) return 0L
        return try { nativeAcquireSurfaceHandle() } catch (_: UnsatisfiedLinkError) { 0L }
    }

    fun releaseNativeWindowHandle(handle: Long) {
        if (!libraryLoaded || handle == 0L) return
        try { nativeReleaseSurfaceHandle(handle) }
        catch (_: UnsatisfiedLinkError) { failure = "Native surface release entry point is unavailable" }
    }

    /** Polls one event as [kind, code, action, timestampNanos]. Kinds 3/4 carry packed X/Y or H/V. */
    fun pollInputEvent(): LongArray? {
        if (!libraryLoaded) return null
        return try { nativePollInput() } catch (_: UnsatisfiedLinkError) { null }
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

    /** Loads SDL3 and verifies its required runtime exports without starting a video driver. */
    fun probeSdl3Runtime(): JSONObject {
        if (!libraryLoaded) return JSONObject().put("loaded", false)
            .put("exportsReady", false).put("reason", "VYRE native bridge unavailable")
        return try {
            System.loadLibrary("SDL3")
            nativeProbeSdl3().also { sdl3Probe = it }
        } catch (_: UnsatisfiedLinkError) {
            JSONObject().put("loaded", false).put("exportsReady", false)
                .put("reason", "SDL3 native library or probe entry point unavailable")
        } catch (_: SecurityException) {
            JSONObject().put("loaded", false).put("exportsReady", false)
                .put("reason", "SDL3 native library could not be loaded")
        }
    }

    fun diagnostics(): JSONObject = JSONObject()
        .put("libraryLoaded", libraryLoaded)
        .put("surfaceAttached", attached)
        .put("width", width)
        .put("height", height)
        .put("generation", generation)
        .put("nativeWindowReady", libraryLoaded && attached && width > 0 && height > 0)
        .put("eglContextCaptured", eglContextCaptured)
        .put("sdl3RuntimeProbe", sdl3Probe ?: JSONObject.NULL)
        .put("glfwReady", false)
        .put("lwjglReady", false)
        .put("failure", failure)
        .put("nativeQueuedInputEvents", try { nativeInputQueueSize() } catch (_: UnsatisfiedLinkError) { -1 })

    private external fun nativeProbeSdl3(): JSONObject
    private external fun nativeAttachSurface(surface: Surface): Boolean
    private external fun nativeResizeSurface(width: Int, height: Int): Boolean
    private external fun nativeDetachSurface()
    private external fun nativeQueueInput(kind: Int, code: Int, action: Int, timestampNanos: Long)
    private external fun nativePollInput(): LongArray?
    private external fun nativeInputQueueSize(): Int
    private external fun nativeCaptureEglState(): LongArray?
    private external fun nativeAcquireSurfaceHandle(): Long
    private external fun nativeReleaseSurfaceHandle(handle: Long)
}
