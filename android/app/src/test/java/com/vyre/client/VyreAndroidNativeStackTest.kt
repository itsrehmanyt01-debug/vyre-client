package com.vyre.client

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class VyreAndroidNativeStackTest {
    @Test fun legacyMetadataSelectsLwjgl2() {
        val profile = VyreAndroidNativeStack.resolve("1.8.9",
            listOf("org.lwjgl.lwjgl:lwjgl:2.9.4-nightly-20150209"))
        assertEquals(VyreAndroidNativeStack.WindowBackend.LWJGL2, profile.windowBackend)
        assertEquals(2, profile.lwjglMajor)
        assertEquals(listOf("lwjgl"), profile.loadOrder)
    }

    @Test fun glfwAndCoreBindingsMustHaveExactSameVersion() {
        val profile = VyreAndroidNativeStack.resolve("1.21.4",
            listOf("org.lwjgl:lwjgl:3.3.3", "org.lwjgl:lwjgl-glfw:3.3.3"))
        assertEquals(VyreAndroidNativeStack.WindowBackend.GLFW, profile.windowBackend)
        assertEquals("3.3.3", profile.expectedLwjglVersion)
        assertTrue(profile.requiredLibraries.containsAll(
            listOf("glfw", "lwjgl", "lwjgl_glfw", "lwjgl_opengl", "lwjgl_stb")))
    }

    @Test fun sdlBackendIsSelectedOnlyWhenMetadataDeclaresSdlBinding() {
        val profile = VyreAndroidNativeStack.resolve("26.1",
            listOf("org.lwjgl:lwjgl:3.4.3", "org.lwjgl:lwjgl-sdl:3.4.3"))
        assertEquals(VyreAndroidNativeStack.WindowBackend.SDL3, profile.windowBackend)
        assertEquals("3.4.3", profile.expectedLwjglVersion)
        assertTrue(profile.requiredLibraries.containsAll(listOf("SDL3", "lwjgl_sdl")))
        assertTrue(profile.loadOrder.contains("lwjgl_sdl"))
    }

    @Test fun mismatchedOrAmbiguousMetadataIsRejected() {
        assertEquals(VyreAndroidNativeStack.WindowBackend.UNSUPPORTED,
            VyreAndroidNativeStack.resolve("x", listOf("org.lwjgl:lwjgl:3.4.3", "org.lwjgl:lwjgl-glfw:3.3.3")).windowBackend)
        assertEquals(VyreAndroidNativeStack.WindowBackend.UNSUPPORTED,
            VyreAndroidNativeStack.resolve("x", listOf("org.lwjgl:lwjgl:3.4.3", "org.lwjgl:lwjgl-sdl:3.4.3", "org.lwjgl:lwjgl-glfw:3.4.3")).windowBackend)
        assertEquals(VyreAndroidNativeStack.WindowBackend.UNSUPPORTED,
            VyreAndroidNativeStack.resolve("latest").windowBackend)
    }
}
