package com.vyre.client

import android.content.Context
import android.opengl.GLSurfaceView
import android.opengl.GLES20
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.util.concurrent.atomic.AtomicLong
import org.json.JSONObject
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/**
 * VYRE-owned Android GLES renderer bootstrap.
 *
 * This proves the native EGL/GLES surface and render loop independently of
 * Minecraft. It is not an LWJGL implementation and does not render Minecraft.
 */
internal class VyreEngineSurface(context: Context, private val nativeWindowBridge: VyreAndroidWindowBridge) : GLSurfaceView(context) {
    @Volatile private var surfaceWidth = 0
    @Volatile private var surfaceHeight = 0
    @Volatile private var surfaceReady = false
    @Volatile private var contextGeneration = 0
    @Volatile private var glRenderer = ""
    @Volatile private var glVersion = ""
    @Volatile private var glVendor = ""
    @Volatile private var glExtensions = ""
    @Volatile private var maxTextureSize = 0
    @Volatile private var maxVertexAttributes = 0
    @Volatile private var maxTextureUnits = 0
    private val renderedFrames = AtomicLong(0)
    private val nativeRuntime = VyreAndroidNativeRuntime(context)
    private val rendererHost = VyreRendererHost()

    /** Selects a version for adapter routing; calls are marshalled onto the GL thread. */
    fun selectMinecraftVersion(versionId: String?) {
        queueEvent { rendererHost.selectMinecraftVersion(versionId) }
    }

    fun diagnostics(): JSONObject = JSONObject()
        .put("surfaceReady", surfaceReady)
        .put("surfaceWidth", surfaceWidth)
        .put("surfaceHeight", surfaceHeight)
        .put("contextGeneration", contextGeneration)
        .put("framesRendered", renderedFrames.get())
        .put("glRenderer", glRenderer)
        .put("glVersion", glVersion)
        .put("glVendor", glVendor)
        .put("glExtensions", glExtensions)
        .put("maxTextureSize", maxTextureSize)
        .put("maxVertexAttributes", maxVertexAttributes)
        .put("maxTextureUnits", maxTextureUnits)
        .put("gles3Available", glVersion.contains("OpenGL ES 3"))
        .put("renderMode", "continuous")
        .put("backend", "VYRE-ANDROID-GLES2")
        .put("minecraftRendererIntegrated", rendererHost.diagnostics().optBoolean("minecraftRenderingIntegrated"))
        .put("rendererHost", rendererHost.diagnostics())
        .put("nativeRuntime", nativeRuntime.diagnostics())
        .put("nativeWindow", nativeWindowBridge.diagnostics())
        .put("rendererSelfTestPassed", surfaceReady && programReady())
        .put("vsync", "platform EGL swap pacing")
    private fun programReady(): Boolean = surfaceReady && glRenderer.isNotBlank() && glVersion.isNotBlank()

    init {
        setEGLContextClientVersion(2)
        preserveEGLContextOnPause = false
        holder.addCallback(object : android.view.SurfaceHolder.Callback {
            override fun surfaceCreated(holder: android.view.SurfaceHolder) {
                nativeWindowBridge.onSurfaceCreated(holder.surface)
            }

            override fun surfaceChanged(
                holder: android.view.SurfaceHolder,
                format: Int,
                width: Int,
                height: Int
            ) {
                nativeWindowBridge.onSurfaceChanged(width, height)
            }

            override fun surfaceDestroyed(holder: android.view.SurfaceHolder) {
                nativeWindowBridge.onSurfaceDestroyed()
            }
        })
        setRenderer(VyrePreviewRenderer())
        renderMode = RENDERMODE_CONTINUOUSLY
        isFocusable = true
        isFocusableInTouchMode = true
    }

    private inner class VyrePreviewRenderer : Renderer {
        private var program = 0
        private var positionLocation = -1
        private var colorLocation = -1
        private lateinit var vertices: FloatBuffer

        override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
            // Capture the EGL context on the GL thread; the native backend may borrow but not destroy it.
            nativeWindowBridge.captureCurrentEglState()
            contextGeneration++
            renderedFrames.set(0)
            val capabilities = VyreLwjglCompat.capabilities()
            glRenderer = capabilities.renderer
            glVersion = capabilities.version
            glVendor = capabilities.vendor
            glExtensions = GLES20.glGetString(GLES20.GL_EXTENSIONS).orEmpty()
            rendererHost.onContextCreated(glVersion, glExtensions)
            maxTextureSize = queryGlLimit(GLES20.GL_MAX_TEXTURE_SIZE)
            maxVertexAttributes = queryGlLimit(GLES20.GL_MAX_VERTEX_ATTRIBS)
            maxTextureUnits = queryGlLimit(GLES20.GL_MAX_COMBINED_TEXTURE_IMAGE_UNITS)
            surfaceReady = false
            VyreLwjglCompat.glClearColor(0.035f, 0.055f, 0.09f, 1f)
            val vertexShader = compileShader(
                VyreLwjglCompat.GL_VERTEX_SHADER,
                "attribute vec2 aPosition; void main(){ gl_Position=vec4(aPosition,0.0,1.0); }"
            )
            val fragmentShader = compileShader(
                VyreLwjglCompat.GL_FRAGMENT_SHADER,
                "precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor=uColor; }"
            )
            program = VyreLwjglCompat.glCreateProgram()
            VyreLwjglCompat.glAttachShader(program, vertexShader)
            VyreLwjglCompat.glAttachShader(program, fragmentShader)
            VyreLwjglCompat.glLinkProgram(program)
            val linked = IntArray(1)
            VyreLwjglCompat.glGetProgrami(program, VyreLwjglCompat.GL_LINK_STATUS).also { linked[0] = it }
            check(linked[0] == 1) {
                "VYRE GLES shader link failed: " + VyreLwjglCompat.glGetProgramInfoLog(program)
            }
            VyreLwjglCompat.glDeleteShader(vertexShader)
            VyreLwjglCompat.glDeleteShader(fragmentShader)
            positionLocation = VyreLwjglCompat.glGetAttribLocation(program, "aPosition")
            colorLocation = VyreLwjglCompat.glGetUniformLocation(program, "uColor")
            val points = floatArrayOf(
                -0.68f, -0.48f,
                 0.68f, -0.48f,
                 0.00f,  0.68f
            )
            vertices = ByteBuffer.allocateDirect(points.size * 4)
                .order(ByteOrder.nativeOrder()).asFloatBuffer()
            vertices.put(points).position(0)
            surfaceReady = true
        }

        override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
            surfaceWidth = width.coerceAtLeast(0)
            surfaceHeight = height.coerceAtLeast(0)
            VyreLwjglCompat.glViewport(0, 0, width.coerceAtLeast(1), height.coerceAtLeast(1))
            rendererHost.onSurfaceChanged(surfaceWidth, surfaceHeight)
        }

        override fun onDrawFrame(gl: GL10?) {
            renderedFrames.incrementAndGet()
            rendererHost.renderFrame()
            VyreLwjglCompat.glClear(VyreLwjglCompat.GL_COLOR_BUFFER_BIT or VyreLwjglCompat.GL_DEPTH_BUFFER_BIT)
            if (program == 0) return
            VyreLwjglCompat.glUseProgram(program)
            VyreLwjglCompat.glUniform4f(colorLocation, 0.22f, 0.78f, 0.92f, 1f)
            VyreLwjglCompat.glEnableVertexAttribArray(positionLocation)
            VyreLwjglCompat.glVertexAttribPointer(positionLocation, 2, VyreLwjglCompat.GL_FLOAT, false, 8, vertices)
            VyreLwjglCompat.glDrawArrays(VyreLwjglCompat.GL_TRIANGLES, 0, 3)
            VyreLwjglCompat.glDisableVertexAttribArray(positionLocation)
        }

        private fun queryGlLimit(parameter: Int): Int {
            val value = IntArray(1)
            GLES20.glGetIntegerv(parameter, value, 0)
            return value[0]
        }

        private fun compileShader(type: Int, source: String): Int {
            val shader = VyreLwjglCompat.glCreateShader(type)
            VyreLwjglCompat.glShaderSource(shader, source)
            VyreLwjglCompat.glCompileShader(shader)
            val compiled = IntArray(1)
            VyreLwjglCompat.glGetShaderi(shader, VyreLwjglCompat.GL_COMPILE_STATUS).also { compiled[0] = it }
            check(compiled[0] == 1) {
                "VYRE GLES shader compile failed: " + VyreLwjglCompat.glGetShaderInfoLog(shader)
            }
            return shader
        }
    }
}
