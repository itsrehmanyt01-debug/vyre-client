package com.vyre.client

/**
 * Version-aware Android native window-system requirements.
 *
 * Minecraft 1.8–1.12 uses the LWJGL 2 window path. Minecraft 1.13–26.2
 * expects the LWJGL 3 GLFW API. Minecraft 26.3+ moved to SDL3; it must not
 * be falsely treated as a GLFW build.
 *
 * These profiles describe required libraries only. Passing file/ELF checks
 * does not prove that a backend implements the full API or renders a game.
 */
internal object VyreAndroidNativeStack {
    enum class WindowBackend { LWJGL2, GLFW, SDL3, UNSUPPORTED }

    data class Profile(
        val minecraftVersion: String,
        val windowBackend: WindowBackend,
        val lwjglMajor: Int,
        /** Load order, without the platform-specific lib prefix or .so suffix. */
        val loadOrder: List<String>,
        val requiredLibraries: Set<String>,
        /** Exact LWJGL Maven version bundled by the Android SDL3 native build, when pinned. */
        val expectedLwjglVersion: String? = null
    )

    fun resolve(versionId: String): Profile {
        val version = versionId.trim()
        val match = Regex("^(?:1\\.(\\d+)(?:\\.\\d+)?|(\\d+)\\.(\\d+)(?:\\.[0-9A-Za-z.-]+)?)$")
            .matchEntire(version)
            ?: return unsupported(version)

        val legacyMinor = match.groupValues[1].toIntOrNull()
        val modernMajor = match.groupValues[2].toIntOrNull()
        val modernMinor = match.groupValues[3].toIntOrNull()

        return when {
            legacyMinor != null && legacyMinor in 8..12 -> Profile(
                version, WindowBackend.LWJGL2, 2,
                loadOrder = listOf("lwjgl"),
                requiredLibraries = setOf("lwjgl")
            )
            legacyMinor != null && legacyMinor >= 13 -> glfwProfile(version)
            modernMajor != null && modernMajor < 26 -> unsupported(version)
            modernMajor == 26 && (modernMinor ?: 0) < 3 -> glfwProfile(version)
            modernMajor != null && modernMajor >= 26 -> sdlProfile(version)
            else -> unsupported(version)
        }
    }

    private fun glfwProfile(version: String) = Profile(
        version, WindowBackend.GLFW, 3,
        loadOrder = listOf("glfw", "lwjgl", "lwjgl_glfw", "lwjgl_opengl", "lwjgl_stb"),
        requiredLibraries = setOf("glfw", "lwjgl", "lwjgl_glfw", "lwjgl_opengl", "lwjgl_stb")
    )

    private fun sdlProfile(version: String) = Profile(
        version, WindowBackend.SDL3, 3,
        loadOrder = listOf("lwjgl", "SDL3", "lwjgl_opengl", "lwjgl_stb", "lwjgl_vma"),
        requiredLibraries = setOf("SDL3", "lwjgl", "lwjgl_opengl", "lwjgl_stb", "lwjgl_vma"),
        expectedLwjglVersion = "3.4.3"
    )

    private fun unsupported(version: String) = Profile(
        version, WindowBackend.UNSUPPORTED, 0, emptyList(), emptySet()
    )
}
