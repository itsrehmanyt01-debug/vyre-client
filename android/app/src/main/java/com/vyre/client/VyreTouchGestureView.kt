package com.vyre.client

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.MotionEvent
import android.view.View
import kotlin.math.hypot

/**
 * Pojav/Zalith-style movement stick and right-side relative camera-look surface.
 * It only produces normalized input events; a Minecraft backend must consume them.
 */
internal class VyreTouchGestureView(context: Context, private val input: VyreInputBridge) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private var stickPointer = -1
    private var lookPointer = -1
    private var stickOriginX = 0f
    private var stickOriginY = 0f
    private var stickX = 0f
    private var stickY = 0f
    private var lastLookX = 0f
    private var lastLookY = 0f
    private val stickRadius get() = dp(58f)
    private val activeKeys = linkedSetOf<String>()

    init {
        isClickable = true
        setBackgroundColor(Color.TRANSPARENT)
        contentDescription = "Movement joystick and camera look area"
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (stickPointer == -1) return
        paint.style = Paint.Style.FILL
        paint.color = Color.argb(48, 160, 190, 230)
        canvas.drawCircle(stickOriginX, stickOriginY, stickRadius, paint)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = dp(2f)
        paint.color = Color.argb(190, 150, 210, 240)
        canvas.drawCircle(stickOriginX, stickOriginY, stickRadius, paint)
        paint.style = Paint.Style.FILL
        paint.color = Color.argb(155, 150, 190, 225)
        canvas.drawCircle(stickX, stickY, dp(24f), paint)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                val index = event.actionIndex
                val x = event.getX(index)
                val y = event.getY(index)
                val pointer = event.getPointerId(index)
                if (x < width * 0.44f && y > height * 0.38f && stickPointer == -1) {
                    stickPointer = pointer
                    stickOriginX = x
                    stickOriginY = y
                    stickX = x
                    stickY = y
                    updateStick(x, y)
                    invalidate()
                    return true
                }
                if (x >= width * 0.44f && lookPointer == -1) {
                    lookPointer = pointer
                    lastLookX = x
                    lastLookY = y
                    return true
                }
                return stickPointer != -1 || lookPointer != -1
            }
            MotionEvent.ACTION_MOVE -> {
                for (index in 0 until event.pointerCount) {
                    val pointer = event.getPointerId(index)
                    val x = event.getX(index)
                    val y = event.getY(index)
                    if (pointer == stickPointer) {
                        val dx = x - stickOriginX
                        val dy = y - stickOriginY
                        val distance = hypot(dx, dy).coerceAtMost(stickRadius)
                        val scale = if (hypot(dx, dy) > 0f) distance / hypot(dx, dy) else 0f
                        stickX = stickOriginX + dx * scale
                        stickY = stickOriginY + dy * scale
                        updateStick(x, y)
                        invalidate()
                    } else if (pointer == lookPointer) {
                        input.pointerMotion(x - lastLookX, y - lastLookY)
                        lastLookX = x
                        lastLookY = y
                    }
                }
                return stickPointer != -1 || lookPointer != -1
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP, MotionEvent.ACTION_CANCEL -> {
                val index = if (event.actionMasked == MotionEvent.ACTION_CANCEL) -1 else event.actionIndex
                val pointer = if (index >= 0) event.getPointerId(index) else -1
                if (event.actionMasked == MotionEvent.ACTION_CANCEL || pointer == stickPointer) {
                    stickPointer = -1
                    updateKeys(emptySet())
                    invalidate()
                }
                if (event.actionMasked == MotionEvent.ACTION_CANCEL || pointer == lookPointer) lookPointer = -1
                return true
            }
        }
        return stickPointer != -1 || lookPointer != -1
    }

    override fun onDetachedFromWindow() {
        // A removed overlay must never leave movement keys logically held.
        cancelGestures()
        super.onDetachedFromWindow()
    }

    fun cancelGestures() {
        stickPointer = -1
        lookPointer = -1
        updateKeys(emptySet())
        invalidate()
    }

    private fun updateStick(x: Float, y: Float) {
        val dx = x - stickOriginX
        val dy = y - stickOriginY
        val next = linkedSetOf<String>()
        val threshold = stickRadius * 0.28f
        if (dy < -threshold) next.add("W")
        if (dy > threshold) next.add("S")
        if (dx < -threshold) next.add("A")
        if (dx > threshold) next.add("D")
        updateKeys(next)
    }

    private fun updateKeys(next: Set<String>) {
        (activeKeys - next).forEach { input.release("touch-stick-$it") }
        (next - activeKeys).forEach { input.press("touch-stick-$it", it) }
        activeKeys.clear()
        activeKeys.addAll(next)
    }

    private fun dp(value: Float): Float = value * resources.displayMetrics.density
}
