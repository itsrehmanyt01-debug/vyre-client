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
        assertEquals(null, profile.expectedLwjglVersion)
    }

    @Test fun minecraft26Point2StillUsesGlfw() {
        val profile = VyreAndroidNativeStack.resolve("26.2")
        assertEquals(VyreAndroidNativeStack.WindowBackend.GLFW, profile.windowBackend)
        assertFalse(profile.requiredLibraries.contains("SDL3"))
        assertTrue(profile.requiredLibraries.contains("glfw"))
    }

    @Test fun minecraft26Point3AndLaterUsePinnedSdlStackRatherThanGlfw() {
        val profile = VyreAndroidNativeStack.resolve("26.3")
        assertEquals(VyreAndroidNativeStack.WindowBackend.SDL3, profile.windowBackend)
        assertEquals(3, profile.lwjglMajor)
        assertEquals("3.4.3", profile.expectedLwjglVersion)
        assertTrue(profile.requiredLibraries.containsAll(
            listOf("SDL3", "lwjgl", "lwjgl_opengl", "lwjgl_stb", "lwjgl_vma")
        ))
        assertFalse(profile.requiredLibraries.contains("lwjgl_sdl"))
        assertFalse(profile.requiredLibraries.contains("glfw"))
        assertEquals("lwjgl", profile.loadOrder.first())
    }

    @Test fun rejectsMalformedAndUnsupportedVersions() {
        assertEquals(VyreAndroidNativeStack.WindowBackend.UNSUPPORTED,
            VyreAndroidNativeStack.resolve("latest").windowBackend)
        assertEquals(VyreAndroidNativeStack.WindowBackend.UNSUPPORTED,
            VyreAndroidNativeStack.resolve("1.7.10").windowBackend)
    }
}
