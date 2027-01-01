package com.vyre.client

import android.content.Context
import android.os.Build
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.RandomAccessFile

/** Inspects Android-packaged JNI libraries before a game backend is allowed to load them. */
internal class VyreAndroidNativeRuntime(private val context: Context) {
    private val libraryDirectory = File(context.applicationInfo.nativeLibraryDir).canonicalFile

    fun diagnostics(versionId: String? = null, libraryCoordinates: Collection<String> = emptyList()): JSONObject {
        val supportedAbis = Build.SUPPORTED_ABIS.toList()
        val selectedAbi = supportedAbis.firstOrNull { it in VyreElfInspector.supportedAbis }
        val files = libraryDirectory.listFiles()?.filter { it.isFile && it.name.endsWith(".so") }
            ?.sortedBy { it.name }.orEmpty()
        val libraries = JSONArray()
        files.forEach { file ->
            val elf = VyreElfInspector.inspect(file, selectedAbi)
            libraries.put(JSONObject().put("name", file.name).put("sizeBytes", file.length())
                .put("elfValid", elf != null).put("elfBits", elf?.bits ?: 0)
                .put("elfMachine", elf?.machine ?: 0).put("abiCompatible", elf?.compatible == true))
        }

        val profile = versionId?.let { id ->
            if (libraryCoordinates.isEmpty()) VyreAndroidNativeStack.resolve(id)
            else VyreAndroidNativeStack.resolve(id, libraryCoordinates)
        }
        val requiredStack = profile?.requiredLibraries.orEmpty().sorted().map { "lib$it.so" }
        val packagedNames = files.map { it.name }.toSet()
        val missingStack = requiredStack.filterNot { it in packagedNames }
        val stackAbiCompatible = profile != null && profile.loadOrder.all { name ->
            val file = File(libraryDirectory, "lib$name.so")
            file.isFile && VyreElfInspector.inspect(file, selectedAbi)?.compatible == true
        }
        val nativeLibrariesReady = profile != null &&
            profile.windowBackend != VyreAndroidNativeStack.WindowBackend.UNSUPPORTED &&
            selectedAbi != null && missingStack.isEmpty() && stackAbiCompatible

        val reason = when {
            versionId.isNullOrBlank() -> "Select a Minecraft version to resolve its Android native window stack"
            profile == null || profile.windowBackend == VyreAndroidNativeStack.WindowBackend.UNSUPPORTED ->
                "This Minecraft version has no configured Android native window profile"
            selectedAbi == null -> "No supported Android ABI was detected"
            missingStack.isNotEmpty() -> "Missing " + profile.windowBackend.name + " runtime libraries: " + missingStack.joinToString()
            !stackAbiCompatible -> "The native window/LWJGL stack does not match this device ABI"
            else -> "Native files passed ABI checks; JNI API compatibility, window lifecycle, input delivery, and real gameplay still need validation"
        }

        return JSONObject()
            .put("process64Bit", Process.is64Bit())
            .put("supportedAbis", JSONArray(supportedAbis))
            .put("selectedAbi", selectedAbi ?: JSONObject.NULL)
            .put("libraryDirectoryExists", libraryDirectory.isDirectory)
            .put("packagedLibraryCount", files.size)
            .put("abiCompatibleLibraryCount", files.count { VyreElfInspector.inspect(it, selectedAbi)?.compatible == true })
            .put("minecraftVersion", versionId ?: JSONObject.NULL)
            .put("windowBackend", profile?.windowBackend?.name ?: JSONObject.NULL)
            .put("lwjglMajor", profile?.lwjglMajor ?: 0)
            .put("requiredNativeStack", JSONArray(requiredStack))
            .put("missingNativeLibraries", JSONArray(missingStack))
            .put("nativeLibrariesReady", nativeLibrariesReady)
            // Never mark gameplay ready from file checks alone.
            .put("nativeRuntimeReady", false)
            .put("readinessReason", reason)
            .put("libraries", libraries)
            .put("supportedAbiTargets", JSONArray(VyreElfInspector.supportedAbis))
    }

    /** Loads an explicitly named, app-private library after ELF/ABI validation. */
    fun loadPackagedLibrary(libraryName: String) {
        require(libraryName.matches(Regex("[A-Za-z0-9_]{1,80}"))) { "Invalid native library name" }
        val abi = Build.SUPPORTED_ABIS.firstOrNull { it in VyreElfInspector.supportedAbis }
            ?: throw IllegalStateException("Unsupported Android CPU architecture")
        loadValidated(libraryName, abi)
    }

    /**
     * Loads the selected version's native stack. GLFW builds must include a real
     * Android libglfw.so as well as LWJGL's liblwjgl_glfw.so. Minecraft 26.3+
     * uses SDL3 rather than GLFW.
     */
    fun loadLwjglStack(versionId: String, libraryCoordinates: Collection<String>) {
        val profile = VyreAndroidNativeStack.resolve(versionId, libraryCoordinates)
        require(profile.windowBackend != VyreAndroidNativeStack.WindowBackend.UNSUPPORTED) {
            "No Android native window backend is configured for Minecraft $versionId"
        }
        val abi = Build.SUPPORTED_ABIS.firstOrNull { it in VyreElfInspector.supportedAbis }
            ?: throw IllegalStateException("Unsupported Android CPU architecture")
        profile.loadOrder.forEach { name -> loadValidated(name, abi) }
    }

    private fun loadValidated(libraryName: String, abi: String) {
        val file = File(libraryDirectory, "lib$libraryName.so").canonicalFile
        require(file.parentFile == libraryDirectory && file.isFile) {
            "Required Android native library is not packaged: lib$libraryName.so"
        }
        val elf = VyreElfInspector.inspect(file, abi)
            ?: throw IllegalStateException("Invalid or incompatible Android native library: lib$libraryName.so")
        require(elf.compatible) { "Native library ABI mismatch: lib$libraryName.so" }
        System.load(file.absolutePath)
    }
}

/** Strict, side-effect-free ELF shared-object header validation for Android JNI payloads. */
internal object VyreElfInspector {
    data class ElfInfo(val bits: Int, val machine: Int, val compatible: Boolean)
    val supportedAbis: Set<String> get() = abiMachines.keys

    private val abiMachines = mapOf(
        "arm64-v8a" to 183, "armeabi-v7a" to 40, "x86_64" to 62, "x86" to 3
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
                if (type != 3 || version != 1L) return null
                val expected = abiMachines[abi] ?: return null
                val expectedBits = if (abi == "arm64-v8a" || abi == "x86_64") 64 else 32
                ElfInfo(bits, machine, bits == expectedBits && machine == expected)
            }
        } catch (_: Exception) {
            null
        }
    }
}
