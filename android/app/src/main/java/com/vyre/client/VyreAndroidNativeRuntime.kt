package com.vyre.client

import android.content.Context
import android.os.Build
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile

/**
 * Inspects Android-packaged JNI libraries before a game backend is allowed to
 * load them. This is deliberately not a substitute for shipping a tested,
 * Android-compatible LWJGL build: the repository currently contains no JNI
 * binaries, so readiness remains false until matching libraries are packaged.
 */
internal class VyreAndroidNativeRuntime(private val context: Context) {

    private val libraryDirectory = File(context.applicationInfo.nativeLibraryDir).canonicalFile

    fun diagnostics(): JSONObject {
        val supportedAbis = Build.SUPPORTED_ABIS.toList()
        val selectedAbi = supportedAbis.firstOrNull { abi -> abi in VyreElfInspector.supportedAbis }
        val libraries = JSONArray()
        val files = libraryDirectory.listFiles()
            ?.filter { it.isFile && it.name.endsWith(".so") }
            ?.sortedBy { it.name }
            .orEmpty()

        files.forEach { file ->
            val elf = VyreElfInspector.inspect(file, selectedAbi)
            libraries.put(JSONObject()
                .put("name", file.name)
                .put("sizeBytes", file.length())
                .put("elfValid", elf != null)
                .put("elfBits", elf?.bits ?: 0)
                .put("elfMachine", elf?.machine ?: 0)
                .put("abiCompatible", elf?.compatible == true))
        }

        val validCount = files.count { VyreElfInspector.inspect(it, selectedAbi)?.compatible == true }
        // The upstream LWJGL Android build's GLFW stub is link-time-only.
        // A real GLFW implementation must also be packaged for runtime.
        val requiredStack = listOf("libglfw.so", "liblwjgl.so", "liblwjgl_opengl.so")
        val packagedNames = files.map { it.name }.toSet()
        val missingStack = requiredStack.filterNot { it in packagedNames }
        val stackAbiCompatible = requiredStack.all { name ->
            val file = File(libraryDirectory, name)
            file.isFile && VyreElfInspector.inspect(file, selectedAbi)?.compatible == true
        }
        val nativeLibrariesReady = selectedAbi != null && missingStack.isEmpty() && stackAbiCompatible
        return JSONObject()
            .put("process64Bit", Process.is64Bit())
            .put("supportedAbis", JSONArray(supportedAbis))
            .put("selectedAbi", selectedAbi ?: JSONObject.NULL)
            .put("libraryDirectoryExists", libraryDirectory.isDirectory)
            .put("packagedLibraryCount", files.size)
            .put("abiCompatibleLibraryCount", validCount)
            .put("requiredLwjglStack", JSONArray(requiredStack))
            .put("missingLwjglLibraries", JSONArray(missingStack))
            .put("nativeLibrariesReady", nativeLibrariesReady)
            .put("libraries", libraries)
            // Matching .so files alone do not prove Minecraft can launch.
            .put("nativeRuntimeReady", false)
            .put("readinessReason", when {
                selectedAbi == null -> "No supported Android ABI was detected"
                missingStack.isNotEmpty() -> "Missing Android runtime libraries: " + missingStack.joinToString()
                !stackAbiCompatible -> "The LWJGL/GLFW runtime stack does not match this device ABI"
                else -> "Native libraries passed ABI checks; VYRE's Android Java bridge and Minecraft renderer still require integration and device tests"
            })
            .put("supportedAbiTargets", JSONArray(VyreElfInspector.supportedAbis))
    }

    /**
     * Loads only an explicitly named library from the app's private native
     * library directory after ELF and ABI validation. Call on engine startup,
     * never from a WebView or user-provided path.
     */
    fun loadPackagedLibrary(libraryName: String) {
        require(libraryName.matches(Regex("[A-Za-z0-9_]{1,80}"))) { "Invalid native library name" }
        val abi = Build.SUPPORTED_ABIS.firstOrNull { it in VyreElfInspector.supportedAbis }
            ?: throw IllegalStateException("Unsupported Android CPU architecture")
        val file = File(libraryDirectory, "lib$libraryName.so").canonicalFile
        require(file.parentFile == libraryDirectory && file.isFile) {
            "Required Android native library is not packaged"
        }
        val elf = VyreElfInspector.inspect(file, abi)
            ?: throw IllegalStateException("Native library has an invalid ELF header or incompatible ABI")
        require(elf.compatible) { "Native library ABI does not match this Android process" }
        System.load(file.absolutePath)
    }

    /**
     * Loads GLFW before LWJGL and its OpenGL binding. Call only from game
     * startup after all three ABI-matched Android libraries are packaged.
     */
    fun loadLwjglStack() {
        val abi = Build.SUPPORTED_ABIS.firstOrNull { it in VyreElfInspector.supportedAbis }
            ?: throw IllegalStateException("Unsupported Android CPU architecture")
        listOf("glfw", "lwjgl", "lwjgl_opengl").forEach { name ->
            val file = File(libraryDirectory, "lib$name.so").canonicalFile
            require(file.parentFile == libraryDirectory && file.isFile) {
                "Required Android native library is not packaged: lib$name.so"
            }
            val elf = VyreElfInspector.inspect(file, abi)
                ?: throw IllegalStateException("Invalid or incompatible Android native library: lib$name.so")
            require(elf.compatible) { "Native library ABI mismatch: lib$name.so" }
            System.load(file.absolutePath)
        }
    }

}

/** Strict, side-effect-free ELF shared-object header validation for Android JNI payloads. */
internal object VyreElfInspector {
    data class ElfInfo(val bits: Int, val machine: Int, val compatible: Boolean)

    val supportedAbis: Set<String> get() = abiMachines.keys

    private val abiMachines = mapOf(
        "arm64-v8a" to 183,
        "armeabi-v7a" to 40,
        "x86_64" to 62,
        "x86" to 3
    )

    fun inspect(file: File, abi: String?): ElfInfo? {
        if (abi == null || !file.isFile || file.length() < 52L) return null
        return try {
            RandomAccessFile(file, "r").use { input ->
                val ident = ByteArray(16)
                input.readFully(ident)
                if (ident[0] != 0x7f.toByte() || ident[1] != 'E'.code.toByte() ||
                    ident[2] != 'L'.code.toByte() || ident[3] != 'F'.code.toByte()) return null
                val bits = when (ident[4].toInt() and 0xff) { 1 -> 32; 2 -> 64; else -> return null }
                val littleEndian = when (ident[5].toInt() and 0xff) { 1 -> true; 2 -> false; else -> return null }
                if ((ident[6].toInt() and 0xff) != 1) return null
                val headerSize = if (bits == 64) 64 else 52
                if (file.length() < headerSize.toLong()) return null
                fun readU16(): Int {
                    val a = input.readUnsignedByte()
                    val b = input.readUnsignedByte()
                    return if (littleEndian) a or (b shl 8) else (a shl 8) or b
                }
                fun readU32(): Long {
                    val bytes = ByteArray(4)
                    input.readFully(bytes)
                    var value = 0L
                    if (littleEndian) {
                        for (i in 3 downTo 0) value = (value shl 8) or (bytes[i].toLong() and 0xff)
                    } else {
                        for (b in bytes) value = (value shl 8) or (b.toLong() and 0xff)
                    }
                    return value
                }
                val type = readU16()
                val machine = readU16()
                val version = readU32()
                if (type != 3 || version != 1L) return null // ET_DYN and current ELF version only
                val expected = abiMachines[abi] ?: return null
                val expectedBits = if (abi == "arm64-v8a" || abi == "x86_64") 64 else 32
                ElfInfo(bits, machine, bits == expectedBits && machine == expected)
            }
        } catch (_: Exception) {
            null
        }
    }
}
