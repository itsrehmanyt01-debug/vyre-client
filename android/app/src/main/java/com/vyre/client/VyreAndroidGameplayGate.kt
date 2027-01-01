package com.vyre.client

import org.json.JSONArray
import org.json.JSONObject

/**
 * Fail-closed gate for real Android Minecraft gameplay.
 *
 * Native library presence is deliberately insufficient: every runtime,
 * window, input, game-backend and renderer integration must be confirmed.
 */
internal object VyreAndroidGameplayGate {
    data class Checks(
        val javaRuntimeVerified: Boolean,
        val gameFilesVerified: Boolean,
        val nativeStackLoaded: Boolean,
        val sdlWindowReady: Boolean,
        val lwjglBridgeReady: Boolean,
        val inputBridgeReady: Boolean,
        val minecraftBackendInstalled: Boolean,
        val rendererValidated: Boolean
    )

    data class Result(val ready: Boolean, val blockers: List<String>) {
        fun toJson(): JSONObject = JSONObject()
            .put("launchReady", ready)
            .put("blockers", JSONArray(blockers))
    }

    fun evaluate(checks: Checks): Result {
        val blockers = buildList {
            if (!checks.javaRuntimeVerified) add("Java runtime has not passed its version probe")
            if (!checks.gameFilesVerified) add("Minecraft client files or assets are incomplete")
            if (!checks.nativeStackLoaded) add("Required Android native stack is not loaded")
            if (!checks.sdlWindowReady) add("SDL3 Android window and event loop are not connected")
            if (!checks.lwjglBridgeReady) add("LWJGL SDL platform bridge is not connected")
            if (!checks.inputBridgeReady) add("Android input is not connected to the game backend")
            if (!checks.minecraftBackendInstalled) add("Version-specific Minecraft game backend is not installed")
            if (!checks.rendererValidated) add("Renderer has not passed exact-version gameplay validation")
        }
        return Result(blockers.isEmpty(), blockers)
    }
}
