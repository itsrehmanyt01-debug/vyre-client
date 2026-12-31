package com.vyre.client

import org.json.JSONObject

/**
 * VYRE's single renderer compatibility router.
 *
 * It classifies Minecraft versions and selects a renderer adapter contract.
 * Classification is not a claim that a game version is playable: an adapter
 * must be registered and pass the renderer/device conformance tests first.
 */
internal object VyreUniversalRenderer {
    enum class ApiFamily {
        LEGACY_PRE_FLATTENING, FLATTENED_RENDERER, MODERN_RENDER_SYSTEM, UNKNOWN
    }

    data class Version(val major: Int, val minor: Int, val patch: Int, val prerelease: String?)

    data class Profile(
        val versionId: String,
        val parsedVersion: Version?,
        val apiFamily: ApiFamily,
        val adapterId: String?,
        val adapterRegistered: Boolean,
        val gameplayValidated: Boolean,
        val reason: String
    ) {
        fun toJson(): JSONObject = JSONObject()
            .put("versionId", versionId)
            .put("apiFamily", apiFamily.name)
            .put("adapterId", adapterId ?: JSONObject.NULL)
            .put("adapterRegistered", adapterRegistered)
            .put("gameplayValidated", gameplayValidated)
            .put("rendererReady", adapterRegistered && gameplayValidated)
            .put("reason", reason)
    }

    /** Implemented by one adapter per materially different Minecraft render API family. */
    interface Adapter {
        val id: String
        val family: ApiFamily
        fun initialize(context: RenderContext)
        fun renderFrame(frame: FrameContext)
        fun resize(width: Int, height: Int)
        fun shutdown()
    }

    data class RenderContext(
        val versionId: String,
        val glMajor: Int,
        val glMinor: Int,
        val glExtensions: Set<String>
    )

    data class FrameContext(
        val frameNumber: Long,
        val partialTick: Float,
        val width: Int,
        val height: Int
    )

    private val adapters = linkedMapOf<ApiFamily, Adapter>()
    private val validatedVersions = mutableSetOf<String>()

    @Synchronized
    fun register(adapter: Adapter) {
        require(adapter.id.matches(Regex("[A-Za-z0-9._-]{1,80}"))) { "Invalid renderer adapter id" }
        require(adapter.family != ApiFamily.UNKNOWN) { "Cannot register an UNKNOWN renderer family" }
        val existing = adapters[adapter.family]
        require(existing == null || existing.id == adapter.id) {
            "A different adapter is already registered for ${adapter.family}"
        }
        adapters[adapter.family] = adapter
    }

    /**
     * Only a successful device/game conformance test should call this.
     * Registration alone never marks a version playable.
     */
    @Synchronized
    fun markGameplayValidated(versionId: String, passed: Boolean) {
        require(parseVersion(versionId) != null) { "Cannot validate an unrecognized Minecraft version" }
        if (passed) validatedVersions.add(versionId) else validatedVersions.remove(versionId)
    }

    @Synchronized
    fun resolve(versionId: String): Profile {
        val version = parseVersion(versionId)
        if (version == null) {
            return Profile(
                versionId, null, ApiFamily.UNKNOWN, null, false, false,
                "Version format is not recognized; renderer compatibility is unknown"
            )
        }
        val family = when {
            version.major == 1 && version.minor <= 12 -> ApiFamily.LEGACY_PRE_FLATTENING
            version.major == 1 && version.minor <= 16 -> ApiFamily.FLATTENED_RENDERER
            version.major == 1 && version.minor <= 20 -> ApiFamily.MODERN_RENDER_SYSTEM
            version.major >= 2 || (version.major == 1 && version.minor >= 21) ->
                ApiFamily.MODERN_RENDER_SYSTEM
            else -> ApiFamily.UNKNOWN
        }
        val adapter = adapters[family]
        val validated = adapter != null && versionId in validatedVersions
        val reason = when {
            family == ApiFamily.UNKNOWN -> "No compatibility family is defined for this version"
            adapter == null -> "Version family detected; renderer adapter is not integrated yet"
            !validated -> "Renderer adapter exists, but this exact Minecraft version is not gameplay-validated"
            else -> "Renderer adapter is registered and this exact version passed gameplay validation"
        }
        return Profile(versionId, version, family, adapter?.id, adapter != null, validated, reason)
    }

    @Synchronized
    fun adapterFor(versionId: String): Adapter? {
        val profile = resolve(versionId)
        return if (profile.gameplayValidated) adapters[profile.apiFamily] else null
    }

    private fun parseVersion(value: String): Version? {
        // Parse numeric core, prerelease, and build metadata independently.
        // Minecraft 1.x versions and future major versions share this parser.
        val match = Regex(
            """^(?:1\\.(\\d+)(?:\\.(\\d+))?|(\\d+)(?:\\.(\\d+))?(?:\\.(\\d+))?)(?:-([0-9A-Za-z.-]+))?(?:\\+([0-9A-Za-z.-]+))?$"""
        ).matchEntire(value) ?: return null

        val isMinecraftOne = value.startsWith("1.")
        val major = if (isMinecraftOne) 1 else match.groupValues[3].toIntOrNull() ?: return null
        val minor = (if (isMinecraftOne) match.groupValues[1] else match.groupValues[4])
            .takeIf { it.isNotEmpty() }?.toIntOrNull() ?: 0
        val patch = (if (isMinecraftOne) match.groupValues[2] else match.groupValues[5])
            .takeIf { it.isNotEmpty() }?.toIntOrNull() ?: 0
        val prerelease = match.groupValues[6].ifBlank { null }
        return Version(major, minor, patch, prerelease)
    }
}
