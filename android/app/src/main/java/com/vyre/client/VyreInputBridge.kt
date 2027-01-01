package com.vyre.client

import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.MotionEvent
import android.widget.FrameLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/** Normalized, bounded input events for VYRE's future GLFW/LWJGL game backend. */
internal data class VyreInputEvent(
    val kind: String,
    val code: String,
    val action: String,
    val eventTimeNanos: Long,
    val nativeCode: Int,
    val pointerX: Float = 0f,
    val pointerY: Float = 0f
) {
    fun toJson() = JSONObject()
        .put("kind", kind).put("code", code).put("action", action)
        .put("eventTimeNanos", eventTimeNanos).put("nativeCode", nativeCode)
        .put("pointerX", pointerX.toDouble()).put("pointerY", pointerY.toDouble())
}

internal object VyreControlLayoutValidator {
    private val allowed = setOf(
        "W","A","S","D","SPACE","SHIFT","CTRL","E","Q","F","R","T","TAB","ESC",
        "1","2","3","4","5","6","7","8","9","0","F1","F2","F3","F5","F11",
        "ENTER","CHAT","INVENTORY","DROP","SWAP_HANDS","SNEAK","SPRINT","JUMP",
        "MOUSE_LEFT","MOUSE_RIGHT","MOUSE_MIDDLE"
    )

    fun parse(raw: String): JSONObject {
        require(raw.length in 2..100_000) { "Control layout is empty or too large" }
        val source = JSONObject(raw)
        require(source.optInt("schemaVersion") == 1) { "Unsupported control layout version" }
        val id = source.optString("id")
        require(id.matches(Regex("[A-Za-z0-9_-]{1,64}"))) { "Invalid control layout ID" }
        val name = source.optString("name").trim()
        require(name.isNotEmpty() && name.length <= 40) { "Invalid control layout name" }
        val opacity = source.optDouble("opacity", Double.NaN)
        require(opacity.isFinite() && opacity in 0.2..1.0) { "Invalid control opacity" }
        val controls = source.optJSONArray("controls") ?: throw IllegalArgumentException("Control list is missing")
        require(controls.length() in 1..40) { "Control layout must contain 1–40 buttons" }
        val ids = HashSet<String>()
        val safeControls = JSONArray()
        for (i in 0 until controls.length()) {
            val item = controls.optJSONObject(i) ?: throw IllegalArgumentException("Invalid control")
            val controlId = item.optString("id")
            require(controlId.matches(Regex("[A-Za-z0-9_-]{1,64}")) && ids.add(controlId)) {
                "Control IDs must be valid and unique"
            }
            val binding = item.optString("binding")
            require(binding in allowed) { "Unsupported keyboard or mouse binding" }
            val x = item.optDouble("x", Double.NaN)
            val y = item.optDouble("y", Double.NaN)
            val w = item.optDouble("w", Double.NaN)
            val h = item.optDouble("h", Double.NaN)
            require(listOf(x,y,w,h).all { it.isFinite() } &&
                x >= 0 && y >= 0 && w in 5.0..40.0 && h in 5.0..30.0 &&
                x + w <= 100 && y + h <= 100) { "Control is outside safe layout bounds" }
            safeControls.put(JSONObject().put("id", controlId)
                .put("label", item.optString("label", binding).take(12))
                .put("binding", binding).put("x", x).put("y", y).put("w", w).put("h", h))
        }
        return JSONObject().put("schemaVersion", 1).put("id", id).put("name", name)
            .put("opacity", opacity).put("controls", safeControls)
    }
}

internal class VyreInputBridge(private val nativeSink: ((VyreInputEvent) -> Unit)? = null) {
    private val queue = ArrayBlockingQueue<VyreInputEvent>(2048)
    private val sequence = AtomicLong(0)
    private val dropped = AtomicLong(0)
    private val pressed = ConcurrentHashMap<String, String>()

    fun press(controlId: String, binding: String) {
        if (pressed.putIfAbsent(controlId, binding) == null) enqueue(binding, "down")
    }

    fun release(controlId: String) {
        val binding = pressed.remove(controlId) ?: return
        enqueue(binding, "up")
    }

    fun releaseAll() {
        pressed.keys.toList().forEach { release(it) }
    }

    /** Queue relative touch-look motion for the GLFW cursor callback. */
    fun pointerMotion(deltaX: Float, deltaY: Float) {
        if (!deltaX.isFinite() || !deltaY.isFinite()) return
        val event = VyreInputEvent("pointer", "CURSOR", "move", System.nanoTime(), 0, deltaX, deltaY)
        if (!queue.offer(event)) { queue.poll(); dropped.incrementAndGet(); queue.offer(event) }
        sequence.incrementAndGet()
        nativeSink?.invoke(event)
    }

    /** Forward a physical Android keyboard key using its GLFW key code. */
    fun hardwareKeyDown(glfwKey: Int, repeat: Boolean = false) {
        if (glfwKey in 32..348 && !repeat) press("hardware-key-$glfwKey", "GLFW_KEY_$glfwKey")
    }

    fun hardwareKeyUp(glfwKey: Int) {
        if (glfwKey in 32..348) release("hardware-key-$glfwKey")
    }

    fun hardwareMouseDown(button: Int) {
        if (button in 0..7) press("hardware-mouse-$button", "GLFW_MOUSE_$button")
    }

    fun hardwareMouseUp(button: Int) {
        if (button in 0..7) release("hardware-mouse-$button")
    }

    /** Called by VYRE's game loop; every down event is paired with an up event. */
    fun drain(maxEvents: Int = 256): List<VyreInputEvent> {
        val result = ArrayList<VyreInputEvent>()
        while (result.size < maxEvents) result.add(queue.poll() ?: break)
        return result
    }

    fun diagnostics(): JSONObject = JSONObject()
        .put("queuedEvents", queue.size)
        .put("pressedControls", pressed.size)
        .put("sequence", sequence.get())
        .put("droppedEvents", dropped.get())
        .put("eventFormat", "normalized-key-mouse-touch-look-glfw-v1")

    private fun enqueue(binding: String, action: String) {
        val mouse = binding.startsWith("MOUSE_") || binding.startsWith("GLFW_MOUSE_")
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
        val nativeCode = if (code.startsWith("GLFW_KEY_")) code.removePrefix("GLFW_KEY_").toIntOrNull() ?: -1
        else if (code.startsWith("GLFW_MOUSE_")) code.removePrefix("GLFW_MOUSE_").toIntOrNull() ?: -1
        else if (mouse) when (code) {
            "MOUSE_LEFT" -> 0
            "MOUSE_RIGHT" -> 1
            "MOUSE_MIDDLE" -> 2
            "GLFW_MOUSE_0" -> 0
            "GLFW_MOUSE_1" -> 1
            "GLFW_MOUSE_2" -> 2
            "GLFW_MOUSE_3" -> 3
            "GLFW_MOUSE_4" -> 4
            "GLFW_MOUSE_5" -> 5
            "GLFW_MOUSE_6" -> 6
            "GLFW_MOUSE_7" -> 7
            else -> -1
        } else when (code) {
            "SPACE" -> 32
            "SHIFT" -> 340
            "CTRL" -> 341
            "TAB" -> 258
            "ESC" -> 256
            "ENTER" -> 257
            "F1" -> 290
            "F2" -> 291
            "F3" -> 292
            "F5" -> 294
            "F11" -> 300
            else -> code.singleOrNull()?.code ?: -1
        }
        if (nativeCode < 0) return
        val event = VyreInputEvent(if (mouse) "mouse" else "key", code, action, System.nanoTime(), nativeCode)
        if (!queue.offer(event)) {
            queue.poll()
            dropped.incrementAndGet()
            queue.offer(event)
        }
        sequence.incrementAndGet()
        nativeSink?.invoke(event)
    }
}

/** Editable touch buttons plus joystick and camera-look gesture input. */
internal class VyreInputOverlayView(
    context: Context,
    private val layout: JSONObject,
    private val input: VyreInputBridge
) : FrameLayout(context) {
    private val buttons = ArrayList<Pair<TextView, JSONObject>>()
    private val opacity = layout.optDouble("opacity", 0.78).toFloat().coerceIn(0.2f, 1f)
    private val gestureView = VyreTouchGestureView(context, input)

    init {
        setBackgroundColor(Color.TRANSPARENT)
        setMotionEventSplittingEnabled(true)
        isClickable = false
        addView(gestureView, LayoutParams(
            LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT
        ))
        val controls = layout.getJSONArray("controls")
        for (index in 0 until controls.length()) {
            val control = controls.getJSONObject(index)
            val controlId = control.getString("id")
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
                            input.press(controlId, binding)
                            view.alpha = (opacity + 0.18f).coerceAtMost(1f)
                            true
                        }
                        MotionEvent.ACTION_UP -> {
                            input.release(controlId)
                            view.alpha = opacity
                            view.performClick()
                            true
                        }
                        MotionEvent.ACTION_CANCEL -> {
                            input.release(controlId)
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

    fun releasePressedControls() {
        input.releaseAll()
        gestureView.cancelGestures()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()
}
