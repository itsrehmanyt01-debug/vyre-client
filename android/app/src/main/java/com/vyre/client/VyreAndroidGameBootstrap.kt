package com.vyre.client

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Safe bridge to the app-private Android Java runtime. */
internal class VyreAndroidJavaRuntimeBridge(private val filesDir: File) {
    data class Runtime(val home: File, val executable: File, val major: Int, val versionOutput: String)

    fun open(requiredMajor: Int): Runtime {
        require(requiredMajor in 8..25) { "Minecraft requires Java $requiredMajor, newer than VYRE's available Android runtimes" }
        val selectedMajor = listOf(8, 17, 21, 25).firstOrNull { it >= requiredMajor }
            ?: throw IllegalStateException("No Android Java runtime can satisfy Java $requiredMajor")
        val home = File(filesDir, "runtimes/android/java-" + selectedMajor).canonicalFile
        val java = File(home, "bin/java").canonicalFile
        require(java.path.startsWith(home.path + File.separator) && java.isFile && java.canExecute()) {
            "Required Java runtime is not installed or executable"
        }
        val output = File(filesDir, ".vyre-java-probe-" + selectedMajor + ".log")
        try {
            val process = ProcessBuilder(java.absolutePath, "-version")
                .directory(filesDir).redirectErrorStream(true).redirectOutput(output).start()
            if (!process.waitFor(12, TimeUnit.SECONDS)) {
                process.destroyForcibly()
                error("Java runtime probe timed out")
            }
            val text = if (output.isFile && output.length() < 16384) output.readText().take(16384) else ""
            require(process.exitValue() == 0) { "Java runtime failed its version probe" }
            val detected = Regex("""version\s+"?(?:1\.)?(\d+)""").find(text)
                ?.groupValues?.get(1)?.toIntOrNull()
            require(detected == selectedMajor && detected >= requiredMajor) {
                "Installed Java runtime cannot satisfy Minecraft's Java $requiredMajor requirement"
            }
            return Runtime(home, java, selectedMajor, text.trim())
        } finally {
            output.delete()
        }
    }
}

/**
 * Resolves official Mojang version metadata into a deterministic launch command.
 * It does not execute Minecraft until the Android LWJGL/native renderer exists.
 */
internal class VyreAndroidGameBootstrap(
    private val context: android.content.Context,
    private val filesDir: File,
    private val nativeRuntime: VyreAndroidNativeRuntime
) {
    private val root = File(filesDir, "instances/default").canonicalFile

    fun prepare(versionId: String, playerName: String, requestedMemoryMb: Int = 2048): JSONObject {
        require(requestedMemoryMb in 512..8192) { "Requested Minecraft memory must be between 512 and 8192 MB" }
        val memoryInfo = android.app.ActivityManager.MemoryInfo()
        (context.getSystemService(android.content.Context.ACTIVITY_SERVICE) as android.app.ActivityManager)
            .getMemoryInfo(memoryInfo)
        val totalMemoryMb = (memoryInfo.totalMem / (1024L * 1024L)).toInt()
        val availableMemoryMb = (memoryInfo.availMem / (1024L * 1024L)).toInt()
        val physicalMemoryLimitMb = (totalMemoryMb * 0.40).toInt().coerceIn(512, 4096)
        val availableMemoryLimitMb = (availableMemoryMb - 512).coerceAtLeast(512)
        val allocatedMemoryMb = minOf(requestedMemoryMb, physicalMemoryLimitMb, availableMemoryLimitMb)
            .coerceIn(512, 4096)
        require(versionId.matches(Regex("[A-Za-z0-9._-]{1,80}"))) { "Invalid Minecraft version" }
        require(playerName.matches(Regex("[A-Za-z0-9_]{3,16}"))) { "Offline player name must be 3–16 valid characters" }
        val versionDir = File(root, "versions/" + versionId).canonicalFile
        require(versionDir.path.startsWith(root.path + File.separator)) { "Invalid version path" }
        val metadataFile = File(versionDir, versionId + ".json")
        val clientJar = File(versionDir, versionId + ".jar")
        require(metadataFile.isFile && clientJar.isFile) { "Install the selected Minecraft version first" }
        val metadata = JSONObject(metadataFile.readText(Charsets.UTF_8))
        require(metadata.optString("id") == versionId) { "Installed version metadata mismatch" }

        val javaMajor = metadata.optJSONObject("javaVersion")?.optInt("majorVersion", 0)
            ?.takeIf { it > 0 } ?: fallbackJavaMajor(versionId)
        val runtime = VyreAndroidJavaRuntimeBridge(filesDir).open(javaMajor)
        val nativeProfile = VyreAndroidNativeStack.resolve(versionId)
        nativeProfile.expectedLwjglVersion?.let { expected ->
            val libraryArray = metadata.optJSONArray("libraries") ?: JSONArray()
            val lwjglCoordinates = (0 until libraryArray.length()).mapNotNull { index ->
                libraryArray.optJSONObject(index)?.optString("name")?.takeIf { it.startsWith("org.lwjgl:") }
            }
            require("org.lwjgl:lwjgl:$expected" in lwjglCoordinates &&
                "org.lwjgl:lwjgl-sdl:$expected" in lwjglCoordinates &&
                lwjglCoordinates.all { it.substringAfterLast(':') == expected }) {
                "Minecraft metadata LWJGL version does not match VYRE's Android native build ($expected)"
            }
        }
        // The current CI payload is limited to the modern SDL3 stack.
        // GLFW and LWJGL2 versions remain blocked, never simulated.
        val nativeStackLoaded = if (nativeProfile.windowBackend == VyreAndroidNativeStack.WindowBackend.SDL3) {
            nativeRuntime.loadLwjglStack(versionId)
            true
        } else {
            false
        }
        val libraries = collectLibraries(metadata)
        val classpathFiles = (libraries + clientJar).distinctBy { it.canonicalPath }
        require(classpathFiles.all { it.isFile }) { "A required Minecraft library is missing" }
        val classpath = classpathFiles.joinToString(File.pathSeparator) { it.absolutePath }
        require(classpath.length <= 180000) { "Minecraft classpath exceeds safe process limits" }

        val assetId = metadata.optJSONObject("assetIndex")?.optString("id").orEmpty()
        val assets = File(root, "assets").canonicalFile
        require(assetId.isNotBlank() && File(assets, "indexes/" + assetId + ".json").isFile) {
            "Minecraft assets are incomplete"
        }
        val gameDir = File(root, "game").canonicalFile
        if (!gameDir.exists()) require(gameDir.mkdirs()) { "Cannot create game directory" }
        val uuid = UUID.nameUUIDFromBytes(("OfflinePlayer:" + playerName).toByteArray(Charsets.UTF_8))
            .toString().replace("-", "")
        val replacements = mapOf(
            "\${auth_player_name}" to playerName,
            "\${version_name}" to versionId,
            "\${game_directory}" to gameDir.absolutePath,
            "\${assets_root}" to assets.absolutePath,
            "\${assets_index_name}" to assetId,
            "\${auth_uuid}" to uuid,
            "\${auth_access_token}" to "0",
            "\${user_type}" to "legacy",
            "\${version_type}" to metadata.optString("type", "release"),
            "\${user_properties}" to "{}",
            "\${natives_directory}" to File(root, "natives/" + versionId).absolutePath,
            "\${launcher_name}" to "VYRE",
            "\${launcher_version}" to "0.1.0",
            "\${classpath}" to classpath
        )

        val jvm = JSONArray()
        val game = JSONArray()
        val modern = metadata.optJSONObject("arguments")
        if (modern != null) {
            appendArguments(modern.optJSONArray("jvm"), jvm, replacements)
            appendArguments(modern.optJSONArray("game"), game, replacements)
        } else {
            jvm.put("-Djava.library.path=" + replacements["\${natives_directory}"])
            tokenize(metadata.optString("minecraftArguments")).forEach { game.put(expand(it, replacements)) }
        }
        // Replace any metadata-provided heap flags with a device-safe allocation.
        for (index in jvm.length() - 1 downTo 0) {
            val argument = jvm.optString(index)
            if (argument.startsWith("-Xms") || argument.startsWith("-Xmx")) jvm.remove(index)
        }
        val initialHeapMb = minOf(512, (allocatedMemoryMb / 2).coerceAtLeast(256))
        jvm.put("-Xms" + initialHeapMb + "m")
        jvm.put("-Xmx" + allocatedMemoryMb + "m")
        jvm.put("-Dfile.encoding=UTF-8")
        jvm.put("-Djava.awt.headless=true")
        if (!hasOption(game, "--username")) game.put("--username").put(playerName)
        if (!hasOption(game, "--uuid")) game.put("--uuid").put(uuid)
        if (!hasOption(game, "--accessToken")) game.put("--accessToken").put("0")

        val mainClass = metadata.optString("mainClass")
        require(mainClass.matches(Regex("[A-Za-z0-9_$.]{1,240}"))) { "Invalid Minecraft main class" }
        val command = JSONArray().put(runtime.executable.absolutePath)
        for (i in 0 until jvm.length()) command.put(jvm.getString(i))
        if (!hasOption(jvm, "-cp")) command.put("-cp").put(classpath)
        command.put(mainClass)
        for (i in 0 until game.length()) command.put(game.getString(i))

        return JSONObject()
            .put("version", versionId)
            .put("requiredJavaMajor", javaMajor)
            .put("javaMajor", runtime.major)
            .put("javaExecutable", runtime.executable.absolutePath)
            .put("javaProbePassed", true)
            .put("mainClass", mainClass)
            .put("libraryCount", libraries.size)
            .put("classpathEntries", classpathFiles.size)
            .put("jvmArgumentCount", jvm.length())
            .put("gameArgumentCount", game.length())
            .put("requestedMemoryMb", requestedMemoryMb)
            .put("allocatedMemoryMb", allocatedMemoryMb)
            .put("deviceTotalMemoryMb", totalMemoryMb)
            .put("deviceAvailableMemoryMb", availableMemoryMb)
            .put("memoryAllocationAppliedToCommand", true)
            .put("command", command)
            .put("accountMode", "offline")
            .put("windowBackend", nativeProfile.windowBackend.name)
            .put("nativeStackLoaded", nativeStackLoaded)
            .put("launchReady", false)
            .put("blockedReason", when {
                nativeProfile.windowBackend == VyreAndroidNativeStack.WindowBackend.UNSUPPORTED ->
                    "No Android native window backend is defined for this Minecraft version"
                nativeProfile.windowBackend == VyreAndroidNativeStack.WindowBackend.GLFW ->
                    "A real Android GLFW implementation and matching LWJGL natives are not integrated for this version"
                nativeProfile.windowBackend == VyreAndroidNativeStack.WindowBackend.LWJGL2 ->
                    "The Android LWJGL 2 native backend is not integrated for this version"
                else ->
                    "SDL3/LWJGL native libraries loaded; SDL Android window/event loop, Minecraft client bootstrap, and renderer adapter are not yet connected"
            })
    }

    private fun collectLibraries(metadata: JSONObject): List<File> {
        val list = metadata.optJSONArray("libraries") ?: JSONArray()
        val output = ArrayList<File>()
        for (i in 0 until list.length()) {
            val lib = list.optJSONObject(i) ?: continue
            if (!rulesAllow(lib.optJSONArray("rules"))) continue
            val artifact = lib.optJSONObject("downloads")?.optJSONObject("artifact")
            if (artifact == null && lib.has("natives")) continue
            val path = artifact?.optString("path")?.takeIf { it.isNotBlank() }
                ?: mavenPath(lib.optString("name"))
            require(path.isNotBlank()) { "Minecraft library has no resolvable artifact path" }
            val file = File(root, "libraries/" + path).canonicalFile
            val libRoot = File(root, "libraries").canonicalFile
            require(file.path.startsWith(libRoot.path + File.separator)) { "Unsafe library path" }
            require(file.isFile) { "Required Minecraft library is missing: " + lib.optString("name") }
            output.add(file)
        }
        return output
    }

    private fun mavenPath(coordinate: String): String {
        val p = coordinate.split(":")
        if (p.size < 3) return ""
        if (!p[0].matches(Regex("[A-Za-z0-9_.-]+")) ||
            !p[1].matches(Regex("[A-Za-z0-9_.-]+")) ||
            !p[2].matches(Regex("[A-Za-z0-9_.+-]+"))) return ""
        val group = p[0].replace('.', '/')
        val suffix = if (p.size > 3) "-" + p[3] else ""
        return group + "/" + p[1] + "/" + p[2] + "/" + p[1] + "-" + p[2] + suffix + ".jar"
    }

    private fun appendArguments(source: JSONArray?, target: JSONArray, replacements: Map<String, String>) {
        if (source == null) return
        for (i in 0 until source.length()) {
            when (val item = source.opt(i)) {
                is String -> target.put(expand(item, replacements))
                is JSONObject -> if (rulesAllow(item.optJSONArray("rules"))) {
                    when (val value = item.opt("value")) {
                        is String -> target.put(expand(value, replacements))
                        is JSONArray -> for (j in 0 until value.length()) {
                            target.put(expand(value.optString(j), replacements))
                        }
                    }
                }
            }
        }
    }

    private fun rulesAllow(rules: JSONArray?): Boolean {
        if (rules == null || rules.length() == 0) return true
        var allowed = false
        for (i in 0 until rules.length()) {
            val rule = rules.optJSONObject(i) ?: continue
            val os = rule.optJSONObject("os")?.optString("name").orEmpty()
            val matches = os.isBlank() || os == "linux"
            if (matches) allowed = rule.optString("action") == "allow"
        }
        return allowed
    }

    private fun expand(value: String, replacements: Map<String, String>): String {
        var result = value
        replacements.forEach { (key, replacement) -> result = result.replace(key, replacement) }
        require(!Regex("""\$\{[^}]+}""").containsMatchIn(result)) { "Unsupported Minecraft argument placeholder" }
        return result
    }

    private fun tokenize(value: String): List<String> {
        val out = ArrayList<String>()
        val token = StringBuilder()
        var quoted = false
        var escaped = false
        for (c in value) {
            when {
                escaped -> { token.append(c); escaped = false }
                c == '\\' -> escaped = true
                c == '"' -> quoted = !quoted
                c.isWhitespace() && !quoted -> {
                    if (token.isNotEmpty()) { out.add(token.toString()); token.setLength(0) }
                }
                else -> token.append(c)
            }
        }
        require(!quoted && !escaped) { "Malformed legacy Minecraft arguments" }
        if (token.isNotEmpty()) out.add(token.toString())
        return out
    }

    private fun hasOption(args: JSONArray, option: String): Boolean {
        for (i in 0 until args.length()) if (args.optString(i) == option) return true
        return false
    }

    private fun fallbackJavaMajor(version: String): Int {
        val normalized = version.removePrefix("1.")
        val parts = normalized.split(".")
        val major = parts.firstOrNull()?.toIntOrNull() ?: return 17
        val minor = parts.getOrNull(1)?.toIntOrNull() ?: 0
        return when {
            version.startsWith("1.8") || (version.startsWith("1.") && major <= 16) -> 8
            version.startsWith("1.17") -> 16
            version.startsWith("1.18") || version.startsWith("1.19") -> 17
            version.startsWith("1.20") && minor <= 4 -> 17
            major >= 26 -> major
            else -> 21
        }
    }
}
