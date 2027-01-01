package com.vyre.client

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VyreAndroidGameplayGateTest {
    private fun completeChecks() = VyreAndroidGameplayGate.Checks(
        javaRuntimeVerified = true,
        gameFilesVerified = true,
        nativeStackLoaded = true,
        sdlWindowReady = true,
        lwjglBridgeReady = true,
        inputBridgeReady = true,
        minecraftBackendInstalled = true,
        rendererValidated = true
    )

    @Test
    fun completeRuntimeIsLaunchReady() {
        val result = VyreAndroidGameplayGate.evaluate(completeChecks())
        assertTrue(result.ready)
        assertTrue(result.blockers.isEmpty())
    }

    @Test
    fun packagedNativeLibrariesAloneNeverEnableGameplay() {
        val result = VyreAndroidGameplayGate.evaluate(
            completeChecks().copy(
                sdlWindowReady = false,
                lwjglBridgeReady = false,
                inputBridgeReady = false,
                minecraftBackendInstalled = false,
                rendererValidated = false
            )
        )
        assertFalse(result.ready)
        assertEquals(5, result.blockers.size)
        assertTrue(result.blockers.any { it.contains("SDL3") })
        assertTrue(result.blockers.any { it.contains("Minecraft game backend") })
        assertTrue(result.blockers.any { it.contains("Renderer") })
    }

    @Test
    fun missingJavaOrGameFilesBlockLaunch() {
        val result = VyreAndroidGameplayGate.evaluate(
            completeChecks().copy(javaRuntimeVerified = false, gameFilesVerified = false)
        )
        assertFalse(result.ready)
        assertEquals(2, result.blockers.size)
    }
}
