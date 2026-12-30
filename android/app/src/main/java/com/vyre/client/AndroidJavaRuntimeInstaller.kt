package com.vyre.client

import android.os.Build
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.xz.XZCompressorInputStream
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Downloads pinned Android OpenJDK builds, verifies the release asset SHA-256,
 * safely extracts the tar.xz archive and smoke-tests the JVM before activation.
 *
 * Runtime binaries are third-party OpenJDK builds; VYRE owns the installer,
 * integrity checks, storage layout and runtime selection.
 */
internal class AndroidJavaRuntimeInstaller(private val filesDir: File) {
    companion object {
        private const val RELEASE_TAG = "openjdk-2026.11.01-0456"
        private const val RELEASE_BASE = "https://github.com/Project-crafting/openjdk-android-hostcraft/releases/download/$RELEASE_TAG/"
        private const val MAX_ARCHIVE_BYTES = 48L * 1024 * 1024
        private const val MAX_EXTRACTED_BYTES = 768L * 1024 * 1024
        private const val MAX_ENTRIES = 100000
        private val ALLOWED_REDIRECT_HOSTS = setOf(
            "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"
        )
        private data class Artifact(val filename: String, val size: Long, val sha256: String)
        private val artifacts = mapOf(
            8 to mapOf(
                "arm64-v8a" to Artifact("jre-8-aarch64.tar.xz", 29212036L, "2e426aa2e4e6cf245903e8c70719c9f74152affa994ff6c0eac8cbf1136750e7"),
                "armeabi-v7a" to Artifact("jre-8-arm.tar.xz", 27621572L, "8084e973fa1fada24f982d06de7c693827545d48499e17cc5dd6ca800c2343b4"),
                "x86" to Artifact("jre-8-x86.tar.xz", 28546084L, "b27cc6fd06d1f9a9749691cfd261bfd976deb962c991943e49c979e5656c103c"),
                "x86_64" to Artifact("jre-8-x86_64.tar.xz", 29804992L, "4c048cb4d1c9ff4b6b50b4235f73811bd482b37a220d925826e8709c81b0ae00")
            ),
            17 to mapOf(
                "arm64-v8a" to Artifact("jre-17-aarch64.tar.xz", 26847324L, "2fc9cc32518abd63ad50a86c91d208496b47251ec9e1097cf4e05d2fe3ce39c1"),
                "armeabi-v7a" to Artifact("jre-17-arm.tar.xz", 25708660L, "36d24ba78cf19f183324aa5c7f0d10ec97ae97aaa46b814fe51d3dce22a46a25"),
                "x86" to Artifact("jre-17-x86.tar.xz", 27025672L, "b06c6d6e165b6f19ad40abbc8c6a0753ea003b601b9181951e118adefd985552"),
                "x86_64" to Artifact("jre-17-x86_64.tar.xz", 27701804L, "e37b045cf1a18efd7c65f2ab27aed752467df385f4c4e7b2083f673c406b601b")
            ),
            21 to mapOf(
                "arm64-v8a" to Artifact("jre-21-aarch64.tar.xz", 28598200L, "c08cfde14f20ea23df983389beb525e556585dad467f434315a2094d2add3f2f"),
                "armeabi-v7a" to Artifact("jre-21-arm.tar.xz", 27284964L, "b379215d482f4408e6688ed37badfa5284530f32b50a706464b59bd83753ccf5"),
                "x86" to Artifact("jre-21-x86.tar.xz", 28713956L, "502b334f569634822a5d4d5a3f928dc3937c67050cb4c86548e7eb660c7d3302"),
                "x86_64" to Artifact("jre-21-x86_64.tar.xz", 29541576L, "461592a74366f9f9dd0dc1f6bfc44fd266c2df3e54ed1775ab6e51939cbcd267")
            ),
            25 to mapOf(
                "arm64-v8a" to Artifact("jre-25-aarch64.tar.xz", 38005340L, "4e423dc5054e4afc7ef3fe4c64dedad78935361fecdebeef647b4ef8bbd88593"),
                "armeabi-v7a" to Artifact("jre-25-arm.tar.xz", 27299080L, "87b36d7cc64ddbb776dae5318602a4e847e3c50e19807e1d5ff32bbdc756cc6c"),
                "x86_64" to Artifact("jre-25-x86_64.tar.xz", 39010648L, "5ae8fc8075e6d5dd39614f5f1f4c844e046c6ad389b85bba9ff511a470c90126")
            )
        )
    }

    fun install(major: Int): JSONObject {
        require(major in setOf(8, 17, 21, 25)) { "Unsupported Android Java runtime version" }
        val abi = Build.SUPPORTED_ABIS.firstOrNull()
            ?: throw IllegalStateException("Android did not report a supported CPU ABI")
        val artifact = artifacts[major]?.get(abi)
            ?: throw IllegalStateException("Java $major runtime is not published for this device ABI ($abi)")
        val runtimeRoot = File(filesDir, "runtimes/android")
        ensurePrivateDirectory(runtimeRoot)
        val archive = File(runtimeRoot, ".${artifact.filename}.part")
        val stage = File(runtimeRoot, ".java-$major-stage")
        val finalDir = File(runtimeRoot, "java-$major")
        val backup = File(runtimeRoot, ".java-$major-backup")
        archive.delete()
        deleteTree(stage)
        deleteTree(backup)
        try {
            downloadAndVerify(artifact, archive)
            extractSafely(archive, stage, major)
            val runtimeImage = File(stage, "java-$major-openjdk")
            validateRuntime(runtimeImage, major, abi)
            smokeTest(runtimeImage)
            if (finalDir.exists()) {
                require(finalDir.renameTo(backup)) { "Could not safely replace the previous Java $major runtime" }
            }
            if (!runtimeImage.renameTo(finalDir)) {
                if (backup.exists()) backup.renameTo(finalDir)
                throw IllegalStateException("Could not activate the verified Java $major runtime")
            }
            deleteTree(backup)
            deleteTree(stage)
            val javaHome = finalDir.absolutePath
            val javaExecutable = File(finalDir, "bin/java")
            return JSONObject()
                .put("success", true)
                .put("majorVersion", major)
                .put("abi", abi)
                .put("runtimeVersion", readJavaVersion(finalDir))
                .put("javaHome", javaHome)
                .put("javaExecutable", javaExecutable.absolutePath)
                .put("archiveBytes", artifact.size)
                .put("sha256Verified", true)
                .put("jvmSmokeTest", "passed")
                .put("message", "Java $major Android runtime installed and JVM smoke-test passed.")
        } finally {
            archive.delete()
            if (stage.exists()) deleteTree(stage)
            if (backup.exists() && !finalDir.exists()) backup.renameTo(finalDir)
        }
    }

    fun status(): JSONObject {
        val root = File(filesDir, "runtimes/android")
        val installed = org.json.JSONArray()
        for (major in listOf(8, 17, 21, 25)) {
            val home = File(root, "java-$major")
            val java = File(home, "bin/java")
            val release = File(home, "release")
            if (home.isDirectory && java.isFile && release.isFile) {
                installed.put(JSONObject()
                    .put("majorVersion", major)
                    .put("runtimeVersion", readJavaVersion(home))
                    .put("javaExecutable", java.absolutePath))
            }
        }
        return JSONObject()
            .put("platform", "android")
            .put("supportedAbis", org.json.JSONArray().apply { Build.SUPPORTED_ABIS.forEach { put(it) } })
            .put("installedRuntimes", installed)
            .put("availableMajorVersions", org.json.JSONArray().put(8).put(17).put(21).put(25))
    }

    private fun downloadAndVerify(artifact: Artifact, destination: File) {
        var current = URL(RELEASE_BASE + artifact.filename)
        var completed = false
        for (redirect in 0..5) {
            require(current.protocol == "https" && current.host.lowercase(Locale.ROOT) in ALLOWED_REDIRECT_HOSTS &&
                current.userInfo == null) { "Java runtime download redirected to an untrusted host" }
            val connection = current.openConnection() as HttpURLConnection
            connection.connectTimeout = 20000
            connection.readTimeout = 45000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("User-Agent", "VYRE-CLIENT-Android")
            try {
                val code = connection.responseCode
                if (code in 300..399) {
                    require(redirect < 5) { "Too many Java runtime download redirects" }
                    current = URL(current, connection.getHeaderField("Location") ?: error("Invalid Java runtime redirect"))
                    continue
                }
                require(code in 200..299) { "Java runtime download failed (HTTP $code)" }
                val contentLength = connection.contentLengthLong
                require(contentLength == artifact.size && contentLength <= MAX_ARCHIVE_BYTES) {
                    "Java runtime archive size did not match the pinned release metadata"
                }
                val digest = MessageDigest.getInstance("SHA-256")
                FileOutputStream(destination).use { output ->
                    BufferedInputStream(connection.inputStream).use { input ->
                        val buffer = ByteArray(65536)
                        var total = 0L
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            total += count
                            require(total <= artifact.size) { "Java runtime archive exceeded its expected size" }
                            digest.update(buffer, 0, count)
                            output.write(buffer, 0, count)
                        }
                        require(total == artifact.size) { "Java runtime archive download was truncated" }
                    }
                }
                val actual = digest.digest().joinToString("") { "%02x".format(it) }
                require(actual == artifact.sha256) { "Java runtime SHA-256 verification failed" }
                completed = true
                break
            } finally {
                connection.disconnect()
            }
        }
        require(completed && destination.isFile) { "Java runtime download did not complete" }
    }

    private fun extractSafely(archive: File, destination: File, major: Int) {
        require(destination.mkdirs()) { "Could not create temporary Java runtime directory" }
        val expectedRoot = "java-$major-openjdk"
        var entries = 0
        var expanded = 0L
        TarArchiveInputStream(XZCompressorInputStream(BufferedInputStream(FileInputStream(archive)))).use { tar ->
            while (true) {
                val entry = tar.nextTarEntry ?: break
                require(++entries <= MAX_ENTRIES) { "Java runtime archive contains too many entries" }
                val raw = entry.name
                val normalizedName = raw.removeSuffix("/")
                require(normalizedName.isNotBlank() && !normalizedName.startsWith("/") && !normalizedName.contains('\\') &&
                    normalizedName.split('/').none { it.isBlank() || it == "." || it == ".." || it.contains(':') }) {
                    "Java runtime archive contains an unsafe path"
                }
                val parts = normalizedName.split('/')
                require(parts.firstOrNull() == expectedRoot) { "Java runtime archive has an unexpected directory layout" }
                require(!entry.isSymbolicLink && !entry.isLink && !entry.isCharacterDevice &&
                    !entry.isBlockDevice && !entry.isFIFO) { "Java runtime archive contains unsupported special files" }
                val output = File(destination, raw).canonicalFile
                require(output.path.startsWith(destination.canonicalPath + File.separator)) {
                    "Java runtime archive path escapes the installation directory"
                }
                if (entry.isDirectory) {
                    if (!output.exists()) require(output.mkdirs()) { "Could not create Java runtime directory" }
                } else {
                    require(entry.isFile && entry.size in 0..(256L * 1024 * 1024)) {
                        "Java runtime archive contains an unsupported or oversized entry"
                    }
                    expanded += entry.size
                    require(expanded <= MAX_EXTRACTED_BYTES) { "Java runtime archive expands beyond the safety limit" }
                    val parent = output.parentFile ?: throw IllegalStateException("Invalid Java runtime archive path")
                    if (!parent.exists()) require(parent.mkdirs()) { "Could not create Java runtime directory" }
                    require(!output.exists()) { "Java runtime archive contains duplicate file paths" }
                    FileOutputStream(output).use { stream ->
                        val buffer = ByteArray(65536)
                        var written = 0L
                        while (true) {
                            val count = tar.read(buffer)
                            if (count < 0) break
                            written += count
                            require(written <= entry.size && written <= 256L * 1024 * 1024) {
                                "Java runtime archive entry exceeded its declared size"
                            }
                            stream.write(buffer, 0, count)
                        }
                        require(written == entry.size) { "Java runtime archive entry was truncated" }
                    }
                    if ((entry.mode and 0x49) != 0) output.setExecutable(true, true)
                }
            }
        }
    }

    private fun validateRuntime(home: File, major: Int, abi: String) {
        require(home.isDirectory) { "Java runtime archive is missing its root directory" }
        val java = File(home, "bin/java")
        val release = File(home, "release")
        require(java.isFile && release.isFile) { "Java runtime archive is missing bin/java or release metadata" }
        java.setExecutable(true, true)
        require(java.canExecute()) { "Java runtime executable permission could not be set" }
        val detected = readJavaVersion(home)
        require(detected == major) { "Downloaded runtime version mismatch: expected Java $major, found Java $detected" }
        val expectedMachine = when (abi) {
            "arm64-v8a" -> 183
            "armeabi-v7a" -> 40
            "x86" -> 3
            "x86_64" -> 62
            else -> throw IllegalStateException("Unsupported Android CPU ABI")
        }
        val jvm = home.walkTopDown().firstOrNull {
            it.isFile && it.name == "libjvm.so" && it.path.contains(File.separator + "server" + File.separator)
        } ?: throw IllegalStateException("Java runtime is missing its HotSpot server JVM")
        val header = ByteArray(20)
        FileInputStream(jvm).use { input -> require(input.read(header) == header.size) { "Invalid JVM library header" } }
        require(header[0] == 0x7f.toByte() && header[1] == 'E'.code.toByte() &&
            header[2] == 'L'.code.toByte() && header[3] == 'F'.code.toByte()) { "JVM library is not a valid ELF binary" }
        val machine = (header[18].toInt() and 0xff) or ((header[19].toInt() and 0xff) shl 8)
        require(machine == expectedMachine) { "JVM library CPU architecture does not match this Android device" }
    }

    private fun smokeTest(home: File) {
        val java = File(home, "bin/java")
        val log = File(home.parentFile, ".java-runtime-smoke-test.log")
        val jvm = home.walkTopDown().firstOrNull {
            it.isFile && it.name == "libjvm.so" && it.path.contains(File.separator + "server" + File.separator)
        } ?: throw IllegalStateException("Java runtime JVM library is missing")
        val libraryDirs = linkedSetOf(
            File(home, "lib").absolutePath,
            jvm.parentFile.absolutePath,
            jvm.parentFile.parentFile.absolutePath
        )
        val process = ProcessBuilder(java.absolutePath, "-version")
            .redirectErrorStream(true)
            .redirectOutput(log)
        process.environment()["JAVA_HOME"] = home.absolutePath
        process.environment()["LD_LIBRARY_PATH"] = (listOfNotNull(
            process.environment()["LD_LIBRARY_PATH"]
        ) + libraryDirs).filter { it.isNotBlank() }.joinToString(File.pathSeparator)
        val running = process.start()
        val completed = running.waitFor(30, TimeUnit.SECONDS)
        if (!completed) {
            running.destroyForcibly()
            log.delete()
            throw IllegalStateException("Java runtime smoke test timed out")
        }
        val output = if (log.isFile) log.readText().take(4096) else ""
        log.delete()
        require(running.exitValue() == 0 && output.contains("version", ignoreCase = true)) {
            "Java runtime was extracted, but its JVM smoke test failed: " + output.take(240)
        }
    }

    private fun readJavaVersion(home: File): Int {
        val release = File(home, "release")
        require(release.isFile) { "Java runtime release metadata is missing" }
        val value = release.useLines { lines ->
            lines.firstOrNull { it.startsWith("JAVA_VERSION=") }
                ?.substringAfter('=')
                ?.trim()
                ?.trim('"')
        } ?: throw IllegalStateException("Java runtime release metadata has no JAVA_VERSION")
        val parts = value.split('.')
        val major = if (parts.firstOrNull() == "1") parts.getOrNull(1)?.toIntOrNull()
            else parts.firstOrNull()?.takeWhile { it.isDigit() }?.toIntOrNull()
        return major ?: throw IllegalStateException("Could not identify Java runtime version")
    }

    private fun ensurePrivateDirectory(directory: File) {
        val base = filesDir.canonicalFile
        val canonical = directory.canonicalFile
        require(canonical.path.startsWith(base.path + File.separator)) { "Java runtime directory escapes private app storage" }
        if (!directory.exists()) require(directory.mkdirs()) { "Could not create private Java runtime directory" }
        require(directory.isDirectory && directory.canonicalFile.path == canonical.path) {
            "Java runtime storage directory is unsafe"
        }
    }

    private fun deleteTree(file: File) {
        if (file.isDirectory && !file.isSymbolicLink()) file.listFiles()?.forEach(::deleteTree)
        if (file.exists()) file.delete()
    }

    private fun File.isSymbolicLink(): Boolean =
        try { canonicalFile.path != absoluteFile.path } catch (_: Exception) { true }
}
