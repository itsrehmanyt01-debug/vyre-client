package com.vyre.client

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VyreRendererHostTest {
    private class FakeLegacyAdapter : VyreUniversalRenderer.Adapter {
        override val id = "test-legacy-host"
        override val family = VyreUniversalRenderer.ApiFamily.LEGACY_PRE_FLATTENING
        var initialized = 0
        var rendered = 0
        var resized = 0
        var shutdown = 0

        override fun initialize(context: VyreUniversalRenderer.RenderContext) {
            initialized++
            assertEquals("1.8.9", context.versionId)
        }
        override fun renderFrame(frame: VyreUniversalRenderer.FrameContext) { rendered++ }
        override fun resize(width: Int, height: Int) { resized++ }
        override fun shutdown() { shutdown++ }
    }

    @Test fun dispatchesOnlyValidatedAdapterAndTracksLifecycle() {
        val adapter = FakeLegacyAdapter()
        VyreUniversalRenderer.register(adapter)
        VyreUniversalRenderer.markGameplayValidated("1.8.9", true)

        val host = VyreRendererHost()
        host.selectMinecraftVersion("1.8.9")
        host.onContextCreated("OpenGL ES 3.2", "GL_EXT_test")
        host.onSurfaceChanged(1280, 720)
        host.renderFrame(0.5f)

        assertEquals(1, adapter.initialized)
        assertEquals(1, adapter.rendered)
        assertTrue(adapter.resized >= 1)
        assertEquals("test-legacy-host", host.diagnostics().optString("activeAdapter"))
        assertTrue(host.diagnostics().optBoolean("minecraftRenderingIntegrated"))

        host.selectMinecraftVersion(null)
        assertEquals(1, adapter.shutdown)
        assertFalse(host.diagnostics().optBoolean("minecraftRenderingIntegrated"))
        VyreUniversalRenderer.markGameplayValidated("1.8.9", false)
    }

    @Test fun doesNotAttachUnvalidatedVersion() {
        val host = VyreRendererHost()
        host.selectMinecraftVersion("1.8.9")
        host.onContextCreated("OpenGL ES 3.2", "")
        assertFalse(host.diagnostics().optBoolean("minecraftRenderingIntegrated"))
    }
}
