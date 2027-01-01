package com.vyre.client

/**
 * GLFW-shaped event adapter. A real Android LWJGL runtime can implement the
 * callback interface without coupling the input overlay to GLFW classes.
 */
internal interface VyreLwjglInputCallbacks {
    fun key(window: Long, key: Int, scancode: Int, action: Int, mods: Int)
    fun mouseButton(window: Long, button: Int, action: Int, mods: Int)
    fun cursorDelta(window: Long, deltaX: Double, deltaY: Double)
}

internal class VyreLwjglInputAdapter {
    fun dispatch(events: List<VyreInputEvent>, callbacks: VyreLwjglInputCallbacks) {
        events.forEach { event ->
            val action = if (event.action == "down") GLFW_PRESS else GLFW_RELEASE
            when (event.kind) {
                "key" -> callbacks.key(0L, event.nativeCode, 0, action, 0)
                "mouse" -> callbacks.mouseButton(0L, event.nativeCode, action, 0)
                "pointer" -> callbacks.cursorDelta(0L, event.pointerX.toDouble(), event.pointerY.toDouble())
            }
        }
    }

    companion object {
        const val GLFW_RELEASE = 0
        const val GLFW_PRESS = 1
        const val GLFW_REPEAT = 2
    }
}
