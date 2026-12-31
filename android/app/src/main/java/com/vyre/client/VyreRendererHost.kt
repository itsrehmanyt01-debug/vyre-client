package com.vyre.client

import org.json.JSONObject

/**
 * Owns the lifecycle of the single shared GL context and routes frames to the
 * version-family adapter only after exact-version gameplay validation.
 *
 * All methods are called by GLSurfaceView.Renderer on its GL thread.
 */
internal class VyreRendererHost {
    private var targetVersionId: String? = null
    private var activeAdapter: VyreUniversalRenderer.Adapter? = null
    private var context: VyreUniversalRenderer.RenderContext? = null
    private var glMajor = 0
    private var glMinor = 0
    private var glExtensions = emptySet<String>()
    private var glContextAvailable = false
    private var width = 0
    private var height = 0
    private var frameNumber = 0L
    private var lastFailure: String? = null

    @Synchronized
    fun selectMinecraftVersion(versionId: String?) {
        targetVersionId = versionId?.takeIf { it.isNotBlank() }
        releaseAdapter()
        refreshRenderContext()
        attachValidatedAdapter()
    }

    @Synchronized
    fun onContextCreated(glVersion: String, extensions: String) {
        // EGL has already replaced the old context; discard context-bound adapter state.
        activeAdapter = null
        context = null
        val parsedGl = Regex("OpenGL ES ([0-9]+)(?:\\.([0-9]+))?")
            .find(glVersion)
        val major = parsedGl?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 0
        val minor = parsedGl?.groupValues?.getOrNull(2)?.toIntOrNull() ?: 0
        glMajor = major
        glMinor = minor
        glExtensions = extensions.split(' ').filter { it.isNotBlank() }.toSet()
        glContextAvailable = true
        refreshRenderContext()
        frameNumber = 0
        lastFailure = null
        attachValidatedAdapter()
    }

    @Synchronized
    fun onSurfaceChanged(width: Int, height: Int) {
        this.width = width.coerceAtLeast(0)
        this.height = height.coerceAtLeast(0)
        try {
            activeAdapter?.resize(this.width, this.height)
        } catch (error: Exception) {
            failAdapter(error)
        }
    }

    @Synchronized
    fun renderFrame(partialTick: Float = 0f) {
        val adapter = activeAdapter ?: return
        try {
            adapter.renderFrame(
                VyreUniversalRenderer.FrameContext(
                    frameNumber = frameNumber++,
                    partialTick = partialTick.coerceIn(0f, 1f),
                    width = width,
                    height = height
                )
            )
        } catch (error: Exception) {
            failAdapter(error)
        }
    }

    @Synchronized
    fun diagnostics(): JSONObject {
        val versionId = targetVersionId
        val profile = versionId?.let(VyreUniversalRenderer::resolve)
        return JSONObject()
            .put("targetVersion", versionId ?: JSONObject.NULL)
            .put("profile", profile?.toJson() ?: JSONObject.NULL)
            .put("glContextAvailable", glContextAvailable)
            .put("activeAdapter", activeAdapter?.id ?: JSONObject.NULL)
            .put("framesDispatched", frameNumber)
            .put("lastFailure", lastFailure ?: JSONObject.NULL)
            .put("minecraftRenderingIntegrated", activeAdapter != null)
    }

    private fun refreshRenderContext() {
        context = targetVersionId?.takeIf { glContextAvailable }?.let { versionId ->
            VyreUniversalRenderer.RenderContext(versionId, glMajor, glMinor, glExtensions)
        }
    }

    private fun attachValidatedAdapter() {
        val versionId = targetVersionId ?: return
        val renderContext = context ?: return
        val adapter = VyreUniversalRenderer.adapterFor(versionId) ?: return
        try {
            adapter.initialize(renderContext)
            activeAdapter = adapter
            if (width > 0 && height > 0) adapter.resize(width, height)
        } catch (error: Exception) {
            lastFailure = error.message ?: error.javaClass.simpleName
            activeAdapter = null
        }
    }

    private fun releaseAdapter() {
        val previous = activeAdapter
        activeAdapter = null
        try {
            previous?.shutdown()
        } catch (error: Exception) {
            lastFailure = error.message ?: error.javaClass.simpleName
        }
    }

    private fun failAdapter(error: Exception) {
        lastFailure = error.message ?: error.javaClass.simpleName
        releaseAdapter()
    }
}
