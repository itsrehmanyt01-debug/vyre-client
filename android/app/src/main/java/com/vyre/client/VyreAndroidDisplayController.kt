package com.vyre.client

import android.app.Activity
import android.content.pm.ActivityInfo
import android.graphics.Point
import android.os.Build
import android.view.View
import android.view.WindowManager
import org.json.JSONObject

/**
 * Owns the Android window/display state used by VYRE's future game surface.
 * It does not pretend Android has a desktop-style resizable game window.
 */
internal class VyreAndroidDisplayController(private val activity: Activity) {
    private var previousSystemUiVisibility: Int? = null
    private var previousOrientation: Int? = null
    private var active = false

    fun enterGameDisplay(landscape: Boolean = true) {
        if (!active) {
            previousSystemUiVisibility = activity.window.decorView.systemUiVisibility
            previousOrientation = activity.requestedOrientation
            active = true
        }
        activity.requestedOrientation = if (landscape) {
            ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        } else {
            ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        }
        val flags = (View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY)
        activity.window.decorView.systemUiVisibility = flags
        activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    fun restoreLauncherDisplay() {
        if (!active) return
        previousOrientation?.let { activity.requestedOrientation = it }
        previousSystemUiVisibility?.let { activity.window.decorView.systemUiVisibility = it }
        activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        previousOrientation = null
        previousSystemUiVisibility = null
        active = false
    }

    fun diagnostics(): JSONObject {
        val metrics = android.util.DisplayMetrics()
        @Suppress("DEPRECATION")
        val display = activity.windowManager.defaultDisplay
        @Suppress("DEPRECATION")
        display.getRealMetrics(metrics)
        val size = Point()
        @Suppress("DEPRECATION")
        display.getRealSize(size)
        val refreshRate = try { display.refreshRate.toDouble() } catch (_: Exception) { 0.0 }
        val rotation = try { display.rotation } catch (_: Exception) { 0 }
        return JSONObject()
            .put("platform", "Android")
            .put("windowMode", "single-activity-surface")
            .put("fullscreenImmersive", active)
            .put("widthPixels", size.x)
            .put("heightPixels", size.y)
            .put("density", metrics.density.toDouble())
            .put("densityDpi", metrics.densityDpi)
            .put("refreshRateHz", refreshRate)
            .put("rotation", rotation)
            .put("orientation", if (size.x >= size.y) "landscape" else "portrait")
            .put("apiLevel", Build.VERSION.SDK_INT)
            .put("resizableDesktopWindow", false)
            .put("vsync", "GLSurfaceView EGL swap pacing (platform-managed)")
    }
}
