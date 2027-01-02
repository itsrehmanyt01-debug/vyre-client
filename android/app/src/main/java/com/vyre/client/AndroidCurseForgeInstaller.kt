package com.vyre.client

import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale

/** Installs one CurseForge release into VYRE's private Android instance after strict SHA-1/size verification. */
internal class AndroidCurseForgeInstaller(private val appFiles: File) {
    companion object {
        private const val MAX_FILE = 512L * 1024 * 1024
        private val exactHosts = setOf("mediafilez.forgecdn.net", "media.forgecdn.net", "edge.forgecdn.net")
    }

    fun install(url: String, filename: String, expectedSha1: String, expectedSize: Long, targetDirectory: String): JSONObject {
        require(targetDirectory in setOf("mods", "resourcepacks", "shaderpacks")) { "Unsupported CurseForge destination" }
        require(filename.matches(Regex("[A-Za-z0-9][A-Za-z0-9._+()_ -]{0,180}"))) { "Invalid CurseForge filename" }
        val extension = if (targetDirectory == "mods") ".jar" else ".zip"
        require(filename.lowercase(Locale.ROOT).endsWith(extension)) { "Only $extension files can be installed into $targetDirectory" }
        require(expectedSha1.matches(Regex("[a-fA-F0-9]{40}"))) { "CurseForge file has no valid SHA-1 checksum" }
        require(expectedSize in 1..MAX_FILE) { "CurseForge file size is outside the safe limit" }

        val root = File(appFiles, "instances/default").canonicalFile
        ensureDirectory(root)
        val directory = File(root, targetDirectory)
        ensureDirectory(directory)
        val destination = File(directory, filename).canonicalFile
        require(destination.parentFile == directory.canonicalFile) { "CurseForge destination escaped its content folder" }
        require(!destination.exists()) { "A file with this name already exists; VYRE will not overwrite it" }

        val temporary = File(directory, ".$filename.vyre-part")
        require(!temporary.exists()) { "A previous temporary download already exists" }
        val connection = openConnection(url)
        try {
            require(connection.contentLengthLong == expectedSize) { "CurseForge download size does not match its declared size" }
            var total = 0L
            val digest = MessageDigest.getInstance("SHA-1")
            FileOutputStream(temporary).use { output ->
                connection.inputStream.use { input ->
                    val buffer = ByteArray(65536)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= expectedSize && total <= MAX_FILE) { "CurseForge download exceeded its declared size" }
                        digest.update(buffer, 0, count)
                        output.write(buffer, 0, count)
                    }
                }
                output.fd.sync()
            }
            require(total == expectedSize) { "CurseForge download was truncated" }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            require(actual == expectedSha1.lowercase(Locale.ROOT)) { "CurseForge SHA-1 verification failed" }
            require(!destination.exists() && temporary.renameTo(destination)) { "Could not safely activate verified CurseForge file" }
            return JSONObject()
                .put("installed", 1).put("filename", filename).put("targetDirectory", targetDirectory)
                .put("size", total).put("sha1Verified", true).put("path", destination.absolutePath)
                .put("playable", false)
                .put("message", "File installed to VYRE's private Android storage. Minecraft launch support is still in development.")
        } catch (error: Exception) {
            temporary.delete()
            throw error
        } finally {
            connection.disconnect()
        }
    }

    private fun openConnection(source: String): HttpURLConnection {
        var current = URL(source)
        repeat(6) { redirect ->
            val host = current.host.lowercase(Locale.ROOT)
            require(current.protocol.equals("https", true) && current.userInfo == null &&
                (host in exactHosts || host.endsWith(".forgecdn.net"))) {
                "CurseForge download URL or redirect is not trusted"
            }
            val connection = current.openConnection() as HttpURLConnection
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 20000
            connection.readTimeout = 45000
            connection.setRequestProperty("User-Agent", "VYRE-CLIENT/0.1.0 (Android)")
            val status = connection.responseCode
            if (status in 300..399) {
                require(redirect < 5) { "CurseForge download exceeded the redirect limit" }
                val location = connection.getHeaderField("Location")
                connection.disconnect()
                current = URL(current, location ?: error("CurseForge redirect has no destination"))
            } else {
                if (status !in 200..299) {
                    connection.disconnect()
                    error("CurseForge download failed (HTTP $status)")
                }
                return connection
            }
        }
        error("CurseForge download exceeded the redirect limit")
    }

    private fun ensureDirectory(directory: File) {
        val base = appFiles.canonicalFile.path + File.separator
        val canonical = directory.canonicalFile
        require(canonical.path.startsWith(base)) { "CurseForge storage path escaped VYRE private storage" }
        if (directory.exists()) {
            require(directory.isDirectory && canonical.path == directory.absoluteFile.canonicalPath) { "CurseForge destination folder is unsafe" }
        } else require(directory.mkdirs()) { "Could not create CurseForge destination folder" }
    }
}
