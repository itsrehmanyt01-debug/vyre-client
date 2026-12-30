package com.vyre.client

import android.opengl.GLES20
import android.os.Build
import java.nio.Buffer

/**
 * VYRE's explicit LWJGL-shaped compatibility facade for the Android renderer.
 *
 * This is a deliberately scoped API bridge, not a drop-in org.lwjgl replacement.
 * It maps the GLES2-compatible subset used by the renderer and fails loudly for
 * legacy fixed-function APIs that OpenGL ES does not provide.
 */
internal object VyreLwjglCompat {
    const val GL_COLOR_BUFFER_BIT = GLES20.GL_COLOR_BUFFER_BIT
    const val GL_DEPTH_BUFFER_BIT = GLES20.GL_DEPTH_BUFFER_BIT
    const val GL_TRIANGLES = GLES20.GL_TRIANGLES
    const val GL_FLOAT = GLES20.GL_FLOAT
    const val GL_VERTEX_SHADER = GLES20.GL_VERTEX_SHADER
    const val GL_FRAGMENT_SHADER = GLES20.GL_FRAGMENT_SHADER
    const val GL_COMPILE_STATUS = GLES20.GL_COMPILE_STATUS
    const val GL_LINK_STATUS = GLES20.GL_LINK_STATUS
    const val GL_ARRAY_BUFFER = GLES20.GL_ARRAY_BUFFER
    const val GL_ELEMENT_ARRAY_BUFFER = GLES20.GL_ELEMENT_ARRAY_BUFFER
    const val GL_TEXTURE_2D = GLES20.GL_TEXTURE_2D
    const val GL_TEXTURE0 = GLES20.GL_TEXTURE0

    data class Capabilities(
        val api: String,
        val majorVersion: Int,
        val minorVersion: Int,
        val vendor: String,
        val renderer: String,
        val version: String,
        val shadingLanguage: String,
        val supportsGles3: Boolean,
        val supportsFixedFunction: Boolean = false,
        val facade: String = "VYRE-LWJGL-shaped-GLES2"
    )

    fun capabilities(): Capabilities {
        fun glString(name: Int) = GLES20.glGetString(name).orEmpty()
        val version = glString(GLES20.GL_VERSION)
        return Capabilities(
            api = "OpenGL ES",
            majorVersion = 2,
            minorVersion = 0,
            vendor = glString(GLES20.GL_VENDOR),
            renderer = glString(GLES20.GL_RENDERER),
            version = version,
            shadingLanguage = glString(GLES20.GL_SHADING_LANGUAGE_VERSION),
            supportsGles3 = Build.VERSION.SDK_INT >= 18 && version.contains("OpenGL ES 3"),
        )
    }

    fun glClear(mask: Int) = GLES20.glClear(mask)
    fun glClearColor(red: Float, green: Float, blue: Float, alpha: Float) =
        GLES20.glClearColor(red, green, blue, alpha)
    fun glViewport(x: Int, y: Int, width: Int, height: Int) =
        GLES20.glViewport(x, y, width, height)
    fun glCreateShader(type: Int): Int = GLES20.glCreateShader(type)
    fun glShaderSource(shader: Int, source: String) = GLES20.glShaderSource(shader, source)
    fun glCompileShader(shader: Int) = GLES20.glCompileShader(shader)
    fun glGetShaderi(shader: Int, parameter: Int): Int {
        val result = IntArray(1)
        GLES20.glGetShaderiv(shader, parameter, result, 0)
        return result[0]
    }
    fun glGetShaderInfoLog(shader: Int): String = GLES20.glGetShaderInfoLog(shader)
    fun glDeleteShader(shader: Int) = GLES20.glDeleteShader(shader)
    fun glCreateProgram(): Int = GLES20.glCreateProgram()
    fun glAttachShader(program: Int, shader: Int) = GLES20.glAttachShader(program, shader)
    fun glLinkProgram(program: Int) = GLES20.glLinkProgram(program)
    fun glGetProgrami(program: Int, parameter: Int): Int {
        val result = IntArray(1)
        GLES20.glGetProgramiv(program, parameter, result, 0)
        return result[0]
    }
    fun glGetProgramInfoLog(program: Int): String = GLES20.glGetProgramInfoLog(program)
    fun glDeleteProgram(program: Int) = GLES20.glDeleteProgram(program)
    fun glUseProgram(program: Int) = GLES20.glUseProgram(program)
    fun glGetAttribLocation(program: Int, name: String): Int = GLES20.glGetAttribLocation(program, name)
    fun glGetUniformLocation(program: Int, name: String): Int = GLES20.glGetUniformLocation(program, name)
    fun glUniform4f(location: Int, x: Float, y: Float, z: Float, w: Float) =
        GLES20.glUniform4f(location, x, y, z, w)
    fun glEnableVertexAttribArray(index: Int) = GLES20.glEnableVertexAttribArray(index)
    fun glDisableVertexAttribArray(index: Int) = GLES20.glDisableVertexAttribArray(index)
    fun glVertexAttribPointer(index: Int, size: Int, type: Int, normalized: Boolean, stride: Int, buffer: Buffer) =
        GLES20.glVertexAttribPointer(index, size, type, normalized, stride, buffer)
    fun glDrawArrays(mode: Int, first: Int, count: Int) = GLES20.glDrawArrays(mode, first, count)
    fun glActiveTexture(texture: Int) = GLES20.glActiveTexture(texture)
    fun glBindTexture(target: Int, texture: Int) = GLES20.glBindTexture(target, texture)
    fun glTexParameteri(target: Int, parameter: Int, value: Int) =
        GLES20.glTexParameteri(target, parameter, value)
    fun glGenTextures(count: Int, textures: IntArray, offset: Int) =
        GLES20.glGenTextures(count, textures, offset)
    fun glDeleteTextures(count: Int, textures: IntArray, offset: Int) =
        GLES20.glDeleteTextures(count, textures, offset)
    fun glBindBuffer(target: Int, buffer: Int) = GLES20.glBindBuffer(target, buffer)
    fun glGenBuffers(count: Int, buffers: IntArray, offset: Int) =
        GLES20.glGenBuffers(count, buffers, offset)
    fun glDeleteBuffers(count: Int, buffers: IntArray, offset: Int) =
        GLES20.glDeleteBuffers(count, buffers, offset)
    fun glBufferData(target: Int, size: Int, data: Buffer?, usage: Int) =
        GLES20.glBufferData(target, size, data, usage)

    /** Explicitly reject APIs that cannot be faithfully represented by GLES2. */
    fun rejectUnsupported(operation: String): Nothing {
        val reason = when (operation) {
            "glBegin", "glEnd", "glVertex2f", "glVertex3f", "glColor3f", "glMatrixMode",
            "glLoadIdentity", "glPushMatrix", "glPopMatrix", "glEnableClientState",
            "glDisableClientState", "glVertexPointer", "glColorPointer", "glTexCoordPointer" ->
                "OpenGL fixed-function/immediate-mode API is not available in OpenGL ES 2.0; use shaders and vertex attributes."
            else -> "This LWJGL API is not implemented by the current VYRE GLES2 compatibility profile."
        }
        throw UnsupportedOperationException("$operation: $reason")
    }
}
