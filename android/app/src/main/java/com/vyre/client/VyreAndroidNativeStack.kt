package com.vyre.client

/**
 * Resolves the Android window backend from the selected version's actual
 * Mojang library metadata. Version-number guesses are unsafe: the presence
 * of a binding coordinate is the source of truth for the LWJGL window API.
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
        val expectedLwjglVersion: String? = null
    )

    fun resolve(versionId: String, libraryCoordinates: Collection<String>): Profile {
        val version = versionId.trim()
        if (!version.matches(Regex("[A-Za-z0-9._-]{1,80}"))) return unsupported(version)
        val coordinates = libraryCoordinates.toSet()

        val lwjgl2 = coordinates.filter { it.startsWith("org.lwjgl.lwjgl:lwjgl:") }
        val lwjgl3 = coordinates.filter { it.startsWith("org.lwjgl:lwjgl:") }
        val glfw = coordinates.filter { it.startsWith("org.lwjgl:lwjgl-glfw:") }
        val sdl = coordinates.filter { it.startsWith("org.lwjgl:lwjgl-sdl:") }

        // Refuse ambiguous metadata instead of guessing which native ABI to load.
        if (lwjgl2.isNotEmpty() && lwjgl3.isNotEmpty()) return unsupported(version)
        if (glfw.isNotEmpty() && sdl.isNotEmpty()) return unsupported(version)

        if (lwjgl2.isNotEmpty()) {
            if (lwjgl2.size != 1 || lwjgl3.isNotEmpty() || glfw.isNotEmpty() || sdl.isNotEmpty()) {
                return unsupported(version)
            }
            return Profile(version, WindowBackend.LWJGL2, 2,
                listOf("lwjgl"), setOf("lwjgl"))
        }

        if (lwjgl3.isEmpty() || lwjgl3.size != 1) return unsupported(version)
        val coreVersion = lwjgl3.single().substringAfterLast(':')
        if (coreVersion.isBlank()) return unsupported(version)

        if (glfw.isNotEmpty()) {
            if (glfw.size != 1 || glfw.single().substringAfterLast(':') != coreVersion) return unsupported(version)
            return Profile(version, WindowBackend.GLFW, 3,
                listOf("glfw", "lwjgl", "lwjgl_glfw", "lwjgl_opengl", "lwjgl_stb"),
                setOf("glfw", "lwjgl", "lwjgl_glfw", "lwjgl_opengl", "lwjgl_stb"),
                expectedLwjglVersion = coreVersion)
        }

        if (sdl.isNotEmpty()) {
            if (sdl.size != 1 || sdl.single().substringAfterLast(':') != coreVersion) return unsupported(version)
            return Profile(version, WindowBackend.SDL3, 3,
                listOf("lwjgl", "SDL3", "lwjgl_sdl", "lwjgl_opengl", "lwjgl_stb"),
                setOf("SDL3", "lwjgl", "lwjgl_sdl", "lwjgl_opengl", "lwjgl_stb"),
                expectedLwjglVersion = coreVersion)
        }

        return unsupported(version)
    }

    /** No metadata means no backend inference from a version string. */
    fun resolve(versionId: String): Profile = unsupported(versionId.trim())

    private fun unsupported(version: String) = Profile(
        version, WindowBackend.UNSUPPORTED, 0, emptyList(), emptySet()
    )
}
