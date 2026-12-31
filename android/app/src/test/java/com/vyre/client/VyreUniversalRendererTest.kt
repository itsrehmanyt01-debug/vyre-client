package com.vyre.client

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Test

class VyreUniversalRendererTest {
    @Test fun classifiesLegacyVersionsWithoutClaimingPlayable() {
        val profile = VyreUniversalRenderer.resolve("1.8.9")
        assertEquals(VyreUniversalRenderer.ApiFamily.LEGACY_PRE_FLATTENING, profile.apiFamily)
        assertNotNull(profile.parsedVersion)
        assertFalse(profile.adapterRegistered)
        assertFalse(profile.gameplayValidated)
    }

    @Test fun classifiesFlattenedVersions() {
        assertEquals(VyreUniversalRenderer.ApiFamily.FLATTENED_RENDERER,
            VyreUniversalRenderer.resolve("1.16.5").apiFamily)
    }

    @Test fun classifiesModernAndFutureVersions() {
        assertEquals(VyreUniversalRenderer.ApiFamily.MODERN_RENDER_SYSTEM,
            VyreUniversalRenderer.resolve("1.21.4").apiFamily)
        assertEquals(VyreUniversalRenderer.ApiFamily.MODERN_RENDER_SYSTEM,
            VyreUniversalRenderer.resolve("26.1").apiFamily)
    }

    @Test fun rejectsMalformedVersionIds() {
        val profile = VyreUniversalRenderer.resolve("1.8.9.2")
        assertEquals(VyreUniversalRenderer.ApiFamily.UNKNOWN, profile.apiFamily)
        assertFalse(profile.adapterRegistered)
        assertFalse(profile.gameplayValidated)
    }

    @Test fun parsesPrereleaseAndBuildMetadata() {
        val profile = VyreUniversalRenderer.resolve("1.21.0-pre1+build.2")
        assertEquals(VyreUniversalRenderer.ApiFamily.MODERN_RENDER_SYSTEM, profile.apiFamily)
        assertNotNull(profile.parsedVersion)
    }
}
