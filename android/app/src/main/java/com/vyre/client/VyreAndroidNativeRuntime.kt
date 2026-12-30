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
    data class ElfInfo(val bits: Int, val machine: Int, val compatible: Boolean)

    private val libraryDirectory = File(context.applicationInfo.nativeLibraryDir).canonicalFile

    fun diagnostics(): JSONObject {
        val supportedAbis = Build.SUPPORTED_ABIS.toList()
        val selectedAbi = supportedAbis.firstOrNull { abi -> abi in ABI_MACHINES.keys }
        val libraries = JSONArray()
        val files = libraryDirectory.listFiles()
            ?.filter { it.isFile && it.name.endsWith(".so") }
            ?.sortedBy { it.name }
            .orEmpty()

        files.forEach { file ->
            val elf = inspectElf(file, selectedAbi)
            libraries.put(JSONObject()
                .put("name", file.name)
                .put("sizeBytes", file.length())
                .put("elfValid", elf != null)
                .put("elfBits", elf?.bits ?: 0)
                .put("elfMachine", elf?.machine ?: 0)
                .put("abiCompatible", elf?.compatible == true))
        }

        val validCount = files.count { inspectElf(it, selectedAbi)?.compatible == true }
        return JSONObject()
            .put("process64Bit", Process.is64Bit())
            .put("supportedAbis", JSONArray(supportedAbis))
            .put("selectedAbi", selectedAbi ?: JSONObject.NULL)
            .put("libraryDirectoryExists", libraryDirectory.isDirectory)
            .put("packagedLibraryCount", files.size)
            .put("abiCompatibleLibraryCount", validCount)
            .put("libraries", libraries)
            .put("nativeRuntimeReady", false)
            .put("readinessReason", when {
                selectedAbi == null -> "No supported Android ABI was detected"
                files.isEmpty() -> "No Android JNI libraries are packaged yet"
                validCount != files.size -> "One or more packaged JNI libraries do not match this device ABI"
                else -> "JNI files passed ELF/ABI inspection; a tested Minecraft LWJGL backend is still required"
            })
            .put("supportedAbiTargets", JSONArray(ABI_MACHINES.keys))
    }

    /**
     * Loads only an explicitly named library from the app's private native
     * library directory after ELF and ABI validation. Call on engine startup,
     * never from a WebView or user-provided path.
     */
    fun loadPackagedLibrary(libraryName: String) {
        require(libraryName.matches(Regex("[A-Za-z0-9_]{1,80}"))) { "Invalid native library name" }
        val abi = Build.SUPPORTED_ABIS.firstOrNull { it in ABI_MACHINES }
            ?: throw IllegalStateException("Unsupported Android CPU architecture")
        val file = File(libraryDirectory, "lib$libraryName.so").canonicalFile
        require(file.parentFile == libraryDirectory && file.isFile) {
            "Required Android native library is not packaged"
        }
        val elf = inspectElf(file, abi)
            ?: throw IllegalStateException("Native library has an invalid ELF header or incompatible ABI")
        require(elf.compatible) { "Native library ABI does not match this Android process" }
        System.load(file.absolutePath)
    }

    private fun inspectElf(file: File, abi: String?): ElfInfo? {
        if (abi == null || !file.isFile || file.length() < 20L) return null
        return try {
            RandomAccessFile(file, "r").use { input ->
                val ident = ByteArray(16)
                input.readFully(ident)
                if (ident[0] != 0x7f.toByte() || ident[1] != 'E'.code.toByte() ||
                    ident[2] != 'L'.code.toByte() || ident[3] != 'F'.code.toByte()) return null
                val bits = when (ident[4].toInt() and 0xff) { 1 -> 32; 2 -> 64; else -> return null }
                val littleEndian = when (ident[5].toInt() and 0xff) { 1 -> true; 2 -> false; else -> return null }
                val low = input.readUnsignedByte()
                val high = input.readUnsignedByte()
                val machine = if (littleEndian) low or (high shl 8) else (low shl 8) or high
                val expected = ABI_MACHINES[abi] ?: return null
                val expectedBits = if (abi == "arm64-v8a" || abi == "x86_64") 64 else 32
                ElfInfo(bits, machine, bits == expectedBits && machine == expected)
            }
        } catch (_: Exception) {
            null
        }
    }

    companion object {
        private val ABI_MACHINES = linkedMapOf(
            "arm64-v8a" to 183,   // EM_AARCH64
            "armeabi-v7a" to 40,  // EM_ARM
            "x86_64" to 62,       // EM_X86_64
            "x86" to 3            // EM_386
        )
    }
}
