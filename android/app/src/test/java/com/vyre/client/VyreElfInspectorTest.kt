package com.vyre.client

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

class VyreElfInspectorTest {
    private fun elf(bits: Int, machine: Int, type: Int = 3, endian: ByteOrder = ByteOrder.LITTLE_ENDIAN): File {
        val headerSize = if (bits == 64) 64 else 52
        val bytes = ByteArray(headerSize)
        bytes[0] = 0x7f
        bytes[1] = 'E'.code.toByte()
        bytes[2] = 'L'.code.toByte()
        bytes[3] = 'F'.code.toByte()
        bytes[4] = (if (bits == 64) 2 else 1).toByte()
        bytes[5] = (if (endian == ByteOrder.LITTLE_ENDIAN) 1 else 2).toByte()
        bytes[6] = 1.toByte()
        ByteBuffer.wrap(bytes).order(endian).apply {
            position(16)
            putShort(type.toShort())
            putShort(machine.toShort())
            putInt(1)
        }
        return File.createTempFile("vyre-elf-", ".so").apply {
            writeBytes(bytes)
            deleteOnExit()
        }
    }

    @Test fun acceptsArm64AndroidSharedObject() {
        val file = elf(64, 183)
        val result = VyreElfInspector.inspect(file, "arm64-v8a")
        assertTrue(result?.compatible == true)
        assertEquals(64, result?.bits)
        assertEquals(183, result?.machine)
    }

    @Test fun acceptsBigEndianHeaderWhenArchitectureMatches() {
        val file = elf(32, 40, endian = ByteOrder.BIG_ENDIAN)
        assertTrue(VyreElfInspector.inspect(file, "armeabi-v7a")?.compatible == true)
    }

    @Test fun rejectsWrongAbiAndNonSharedElf() {
        assertFalse(VyreElfInspector.inspect(elf(64, 183), "x86_64")?.compatible == true)
        assertNull(VyreElfInspector.inspect(elf(64, 183, type = 2), "arm64-v8a"))
    }

    @Test fun rejectsTruncatedAndUnknownFiles() {
        val file = File.createTempFile("vyre-bad-", ".so")
        file.writeBytes(byteArrayOf(0x7f, 0x45, 0x4c, 0x46))
        assertNull(VyreElfInspector.inspect(file, "arm64-v8a"))
        file.delete()
    }
}
