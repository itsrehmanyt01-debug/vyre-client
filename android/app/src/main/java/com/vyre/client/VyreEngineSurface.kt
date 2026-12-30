package com.vyre.client

import android.content.Context
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/**
 * VYRE-owned Android GLES renderer bootstrap.
 *
 * This proves the native EGL/GLES surface and render loop independently of
 * Minecraft. It is not an LWJGL implementation and does not render Minecraft.
 */
internal class VyreEngineSurface(context: Context) : GLSurfaceView(context) {
    init {
        setEGLContextClientVersion(2)
        preserveEGLContextOnPause = false
        setRenderer(VyrePreviewRenderer())
        renderMode = RENDERMODE_CONTINUOUSLY
        isFocusable = true
        isFocusableInTouchMode = true
    }

    private class VyrePreviewRenderer : Renderer {
        private var program = 0
        private var positionLocation = -1
        private var colorLocation = -1
        private lateinit var vertices: FloatBuffer

        override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
            GLES20.glClearColor(0.035f, 0.055f, 0.09f, 1f)
            val vertexShader = compileShader(
                GLES20.GL_VERTEX_SHADER,
                "attribute vec2 aPosition; void main(){ gl_Position=vec4(aPosition,0.0,1.0); }"
            )
            val fragmentShader = compileShader(
                GLES20.GL_FRAGMENT_SHADER,
                "precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor=uColor; }"
            )
            program = GLES20.glCreateProgram()
            GLES20.glAttachShader(program, vertexShader)
            GLES20.glAttachShader(program, fragmentShader)
            GLES20.glLinkProgram(program)
            val linked = IntArray(1)
            GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, linked, 0)
            check(linked[0] == GLES20.GL_TRUE) {
                "VYRE GLES shader link failed: " + GLES20.glGetProgramInfoLog(program)
            }
            GLES20.glDeleteShader(vertexShader)
            GLES20.glDeleteShader(fragmentShader)
            positionLocation = GLES20.glGetAttribLocation(program, "aPosition")
            colorLocation = GLES20.glGetUniformLocation(program, "uColor")
            val points = floatArrayOf(
                -0.68f, -0.48f,
                 0.68f, -0.48f,
                 0.00f,  0.68f
            )
            vertices = ByteBuffer.allocateDirect(points.size * 4)
                .order(ByteOrder.nativeOrder()).asFloatBuffer()
            vertices.put(points).position(0)
        }

        override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
            GLES20.glViewport(0, 0, width.coerceAtLeast(1), height.coerceAtLeast(1))
        }

        override fun onDrawFrame(gl: GL10?) {
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
            if (program == 0) return
            GLES20.glUseProgram(program)
            GLES20.glUniform4f(colorLocation, 0.22f, 0.78f, 0.92f, 1f)
            GLES20.glEnableVertexAttribArray(positionLocation)
            GLES20.glVertexAttribPointer(positionLocation, 2, GLES20.GL_FLOAT, false, 8, vertices)
            GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, 3)
            GLES20.glDisableVertexAttribArray(positionLocation)
        }

        private fun compileShader(type: Int, source: String): Int {
            val shader = GLES20.glCreateShader(type)
            GLES20.glShaderSource(shader, source)
            GLES20.glCompileShader(shader)
            val compiled = IntArray(1)
            GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, compiled, 0)
            check(compiled[0] == GLES20.GL_TRUE) {
                "VYRE GLES shader compile failed: " + GLES20.glGetShaderInfoLog(shader)
            }
            return shader
        }
    }
}
