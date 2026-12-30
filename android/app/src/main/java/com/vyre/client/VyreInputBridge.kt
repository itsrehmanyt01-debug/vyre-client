package com.vyre.client

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicLong

/** A normalized keyboard/mouse event for VYRE's future Minecraft input backend. */
internal data class VyreInputEvent(
    val kind: String,
    val code: String,
    val action: String,
    val eventTimeNanos: Long
) {
    fun toJson() = JSONObject()
        .put("kind", kind).put("code", code).put("action", action)
        .put("eventTimeNanos", eventTimeNanos)
}

internal class VyreInputBridge {
    private val queue = ConcurrentLinkedQueue<VyreInputEvent>()
    private val sequence = AtomicLong(0)
    private val pressed = ConcurrentHashMapCompat<String, Boolean>()

    fun press(binding: String) {
        if (pressed.putIfAbsent(binding)) enqueue(binding, "down")
    }

    fun release(binding: String) {
        if (pressed.remove(binding)) enqueue(binding, "up")
    }

    fun releaseAll() {
        pressed.keys().forEach { release(it) }
    }

    fun drain(maxEvents: Int = 256): List<VyreInputEvent> {
        val result = ArrayList<VyreInputEvent>()
        while (result.size < maxEvents) result.add(queue.poll() ?: break)
        return result
    }

    fun diagnostics(): JSONObject = JSONObject()
        .put("queuedEvents", queue.size)
        .put("pressedControls", pressed.size())
        .put("sequence", sequence.get())
        .put("eventFormat", "normalized-key-mouse-v1")

    private fun enqueue(binding: String, action: String) {
        val mouse = binding.startsWith("MOUSE_")
        val code = when (binding) {
            "CHAT" -> "T"
            "INVENTORY" -> "E"
            "DROP" -> "Q"
            "SWAP_HANDS" -> "F"
            "SNEAK" -> "SHIFT"
            "SPRINT" -> "CTRL"
            "JUMP" -> "SPACE"
            else -> binding
        }
        queue.offer(VyreInputEvent(if (mouse) "mouse" else "key", code, action, System.nanoTime()))
        sequence.incrementAndGet()
    }

    private class ConcurrentHashMapCompat<K, V> {
        private val map = java.util.concurrent.ConcurrentHashMap<K, V>()
        fun putIfAbsent(key: K): Boolean = map.putIfAbsent(key, true as V) == null
        fun remove(key: K): Boolean = map.remove(key) != null
        fun keys(): List<K> = map.keys().toList()
        fun size(): Int = map.size
    }
}

/**
 * Touch-only Pojav-style button surface. It emits press/release events, never
 * a joystick or pointer-look control. Layout is validated before construction.
 */
internal class VyreInputOverlayView(
    context: Context,
    private val layout: JSONObject,
    private val input: VyreInputBridge
) : FrameLayout(context) {
    private val buttons = ArrayList<Pair<TextView, JSONObject>>()
    private val opacity = layout.optDouble("opacity", 0.78).toFloat().coerceIn(0.2f, 1f)

    init {
        setBackgroundColor(Color.TRANSPARENT)
        isClickable = false
        val controls = layout.getJSONArray("controls")
        for (index in 0 until controls.length()) {
            val control = controls.getJSONObject(index)
            val binding = control.getString("binding")
            val label = control.optString("label", binding).take(12)
            val button = TextView(context).apply {
                text = label
                gravity = Gravity.CENTER
                setTextColor(Color.WHITE)
                textSize = 12f
                typeface = Typeface.DEFAULT_BOLD
                isClickable = true
                isFocusable = true
                alpha = opacity
                background = GradientDrawable().apply {
                    setColor(Color.argb(178, 15, 24, 38))
                    setStroke(dp(1), Color.argb(210, 80, 190, 220))
                    cornerRadius = dp(10).toFloat()
                }
                contentDescription = "VYRE control $label"
                setOnTouchListener { view, event ->
                    when (event.actionMasked) {
                        MotionEvent.ACTION_DOWN -> {
                            input.press(binding)
                            view.alpha = (opacity + 0.18f).coerceAtMost(1f)
                            true
                        }
                        MotionEvent.ACTION_UP -> {
                            input.release(binding)
                            view.alpha = opacity
                            view.performClick()
                            true
                        }
                        MotionEvent.ACTION_CANCEL -> {
                            input.release(binding)
                            view.alpha = opacity
                            true
                        }
                        else -> true
                    }
                }
            }
            addView(button)
            buttons.add(button to control)
        }
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w <= 0 || h <= 0) return
        buttons.forEach { (button, control) ->
            val x = control.optDouble("x", 0.0).toFloat().coerceIn(0f, 100f)
            val y = control.optDouble("y", 0.0).toFloat().coerceIn(0f, 100f)
            val width = control.optDouble("w", 10.0).toFloat().coerceIn(5f, 40f)
            val height = control.optDouble("h", 10.0).toFloat().coerceIn(5f, 30f)
            val lp = LayoutParams(
                maxOf(dp(44), (w * width / 100f).toInt()),
                maxOf(dp(40), (h * height / 100f).toInt())
            )
            lp.leftMargin = (w * x / 100f).toInt().coerceAtMost((w - lp.width).coerceAtLeast(0))
            lp.topMargin = (h * y / 100f).toInt().coerceAtMost((h - lp.height).coerceAtLeast(0))
            button.layoutParams = lp
        }
    }

    fun releasePressedControls() = input.releaseAll()

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
