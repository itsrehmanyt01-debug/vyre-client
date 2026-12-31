package com.vyre.client

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VyreAndroidNativeStackTest {
    @Test fun legacyVersionsUseLwjgl2WindowStack() {
        val profile = VyreAndroidNativeStack.resolve("1.8.9")
        assertEquals(VyreAndroidNativeStack.WindowBackend.LWJGL2, profile.windowBackend)
        assertEquals(2, profile.lwjglMajor)
        assertEquals(listOf("lwjgl"), profile.loadOrder)
    }

    @Test fun modernGlfwVersionsRequireTheGlfwBindingAndImplementation() {
        val profile = VyreAndroidNativeStack.resolve("1.21.4")
        assertEquals(VyreAndroidNativeStack.WindowBackend.GLFW, profile.windowBackend)
        assertTrue(profile.requiredLibraries.containsAll(
            listOf("glfw", "lwjgl", "lwjgl_glfw", "lwjgl_opengl", "lwjgl_stb")
        ))
        assertEquals("glfw", profile.loadOrder.first())
    }

    @Test fun minecraft26Point3AndLaterUseSdlRatherThanGlfw() {
        val profile = VyreAndroidNativeStack.resolve("26.3")
        assertEquals(VyreAndroidNativeStack.WindowBackend.SDL3, profile.windowBackend)
        assertTrue(profile.requiredLibraries.contains("SDL3"))
        assertFalse(profile.requiredLibraries.contains("lwjgl_sdl"))
        assertFalse(profile.requiredLibraries.contains("glfw"))
    }

    @Test fun rejectsMalformedAndUnsupportedVersions() {
        assertEquals(VyreAndroidNativeStack.WindowBackend.UNSUPPORTED,
            VyreAndroidNativeStack.resolve("latest").windowBackend)
        assertEquals(VyreAndroidNativeStack.WindowBackend.UNSUPPORTED,
            VyreAndroidNativeStack.resolve("1.7.10").windowBackend)
    }
}
