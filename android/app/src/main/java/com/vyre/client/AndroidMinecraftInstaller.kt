package com.vyre.client

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale

/**
 * Android-side Mojang game-file provisioner.
 * Downloads only official metadata-declared client/library/assets, verifies SHA-1,
 * and writes beneath the app-private instance directory. It deliberately does
 * not fetch desktop native classifiers or claim Android rendering/launch support.
 */
internal class AndroidMinecraftInstaller(private val appFiles: File) {
    companion object {
        private const val MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
        private const val MAX_METADATA = 16L * 1024 * 1024
        private const val MAX_FILE = 512L * 1024 * 1024
        private const val MAX_TOTAL = 3L * 1024 * 1024 * 1024
        private const val MAX_FILES = 100_000
        private val allowedHosts = setOf(
            "piston-meta.mojang.com", "piston-data.mojang.com", "launchermeta.mojang.com", "launcher.mojang.com",
            "resources.download.minecraft.net", "libraries.minecraft.net",
            "repo.maven.apache.org", "repo1.maven.org", "maven.fabricmc.net",
            "maven.quiltmc.org", "meta.fabricmc.net", "meta.quiltmc.org", "maven.minecraftforge.net", "maven.neoforged.net"
        )
    }

    private var downloadedTotal = 0L

    fun install(versionId: String): JSONObject = install(versionId, "Vanilla", null)

    fun install(versionId: String, loader: String, loaderVersion: String?): JSONObject {
        downloadedTotal = 0L
        require(versionId.matches(Regex("[A-Za-z0-9._-]{1,80}"))) { "Invalid Minecraft version ID" }
        val root = File(appFiles, "instances/default")
        ensureDirectory(root)
        val manifest = JSONObject(String(fetch(MANIFEST, MAX_METADATA), Charsets.UTF_8))
        val versions = manifest.optJSONArray("versions") ?: error("Official Minecraft manifest has no version list")
        var versionUrl: String? = null
        for (index in 0 until versions.length()) {
            val item = versions.optJSONObject(index) ?: continue
            if (item.optString("id") == versionId) {
                versionUrl = item.optString("url").takeIf { it.isNotBlank() }
                break
            }
        }
        val metadataUrl = versionUrl ?: error("Minecraft version was not found in Mojang's official manifest")
        val metadataBytes = fetch(metadataUrl, MAX_METADATA)
        val metadata = JSONObject(String(metadataBytes, Charsets.UTF_8))
        require(metadata.optString("id") == versionId) { "Minecraft metadata version ID mismatch" }
        val loaderProfile = resolveLoaderProfile(versionId, loader, loaderVersion)
        if (loaderProfile != null) mergeLoaderProfile(metadata, loaderProfile, loader, loaderVersion!!)
        val downloads = metadata.optJSONObject("downloads") ?: error("Minecraft metadata has no download section")
        val client = downloads.optJSONObject("client") ?: error("This version has no official client JAR")
        val clientUrl = client.optString("url")
        val clientSha = client.optString("sha1")
        validateDescriptor(clientUrl, clientSha, client.optLong("size", -1L))

        val versionsDir = File(root, "versions/$versionId")
        ensureDirectory(versionsDir)
        val clientFile = File(versionsDir, "$versionId.jar")
        downloadVerified(clientUrl, clientFile, clientSha, client.optLong("size", -1L))

        val libraries = metadata.optJSONArray("libraries") ?: JSONArray()
        var libraryCount = 0
        for (index in 0 until libraries.length()) {
            val library = libraries.optJSONObject(index) ?: continue
            // Android must not install Linux/Windows/macOS native classifiers.
            // The Android renderer will provide its own native integration later.
            val artifact = library.optJSONObject("downloads")?.optJSONObject("artifact")
            val relative: String
            val url: String
            val sha1: String
            val size: Long
            if (artifact != null) {
                relative = safeRelative(artifact.optString("path"))
                url = artifact.optString("url")
                sha1 = artifact.optString("sha1")
                size = artifact.optLong("size", -1L)
            } else {
                // Older (pre-downloads.artifact) Mojang metadata uses Maven coordinates.
                // Resolve the repository checksum sidecar over HTTPS before downloading.
                if (library.has("natives")) continue
                val coordinate = library.optString("name")
                val parsed = parseMavenCoordinate(coordinate)
                relative = parsed.first
                val base = library.optString("url", "https://libraries.minecraft.net/")
                require(base.startsWith("https://", true)) { "Legacy library repository must use HTTPS" }
                val normalizedBase = if (base.endsWith("/")) base else "$base/"
                url = normalizedBase + relative
                val checksumText = String(fetch(url + ".sha1", 256), Charsets.UTF_8).trim()
                sha1 = checksumText.take(40)
                size = -1L
            }
            validateDescriptor(url, sha1, size)
            downloadVerified(url, File(root, "libraries/$relative"), sha1, size)
            libraryCount++
            require(libraryCount <= MAX_FILES) { "Minecraft metadata contains too many libraries" }
        }

        val assetDescriptor = metadata.optJSONObject("assetIndex") ?: error("Minecraft metadata has no asset index")
        val assetId = safeSegment(assetDescriptor.optString("id"))
        val assetUrl = assetDescriptor.optString("url")
        val assetSha = assetDescriptor.optString("sha1")
        validateDescriptor(assetUrl, assetSha, assetDescriptor.optLong("size", -1L))
        val indexFile = File(root, "assets/indexes/$assetId.json")
        downloadVerified(assetUrl, indexFile, assetSha, assetDescriptor.optLong("size", -1L))
        val assetIndex = JSONObject(indexFile.readText(Charsets.UTF_8))
        val objects = assetIndex.optJSONObject("objects") ?: error("Minecraft asset index has no objects map")
        require(objects.length() <= MAX_FILES) { "Minecraft asset index contains too many objects" }
        val iterator = objects.keys()
        var assetCount = 0
        while (iterator.hasNext()) {
            val logicalName = iterator.next()
            val item = objects.optJSONObject(logicalName) ?: error("Invalid asset entry")
            val hash = item.optString("hash").lowercase(Locale.ROOT)
            val size = item.optLong("size", -1L)
            require(hash.matches(Regex("[a-f0-9]{40}")) && size in 0..MAX_FILE) { "Invalid Minecraft asset metadata" }
            val objectFile = File(root, "assets/objects/${hash.substring(0, 2)}/$hash")
            val objectUrl = "https://resources.download.minecraft.net/${hash.substring(0, 2)}/$hash"
            downloadVerified(objectUrl, objectFile, hash, size)
            assetCount++
        }

        // Save official metadata merged with the selected integrity-verified loader profile.
        val metadataFile = File(versionsDir, "$versionId.json")
        writeAtomically(metadataFile, metadata.toString().toByteArray(Charsets.UTF_8))
        return JSONObject()
            .put("version", versionId)
            .put("clientJar", clientFile.absolutePath)
            .put("librariesInstalled", libraryCount)
            .put("assetsInstalled", assetCount)
            .put("assetIndex", assetId)
            .put("metadataSaved", true)
            .put("loader", loader)
            .put("loaderVersion", loaderVersion ?: JSONObject.NULL)
            .put("verified", true)
            .put("playable", false)
            .put("message", "Minecraft $versionId $loader files downloaded and SHA-1 verified. Android Minecraft rendering and gameplay launch are not yet integrated.")
    }


    private fun resolveLoaderProfile(gameVersion: String, loader: String, loaderVersion: String?): JSONObject? {
        if (loader == "Vanilla") {
            require(loaderVersion.isNullOrBlank()) { "Vanilla does not use a loader version" }
            return null
        }
        require(loader == "Fabric" || loader == "Quilt") { "Android currently supports Vanilla, Fabric and Quilt file provisioning only" }
        require(!loaderVersion.isNullOrBlank() && loaderVersion.matches(Regex("[A-Za-z0-9._+-]{1,100}"))) {
            "A valid $loader loader version is required"
        }
        val endpoint = if (loader == "Fabric") {
            "https://meta.fabricmc.net/v2/versions/loader/$gameVersion/$loaderVersion/profile/json"
        } else {
            "https://meta.quiltmc.org/v3/versions/loader/$gameVersion/$loaderVersion/profile/json"
        }
        val profile = JSONObject(String(fetch(endpoint, MAX_METADATA), Charsets.UTF_8))
        require(profile.optString("inheritsFrom") == gameVersion) { "$loader profile does not match the selected Minecraft version" }
        val expectedPrefix = if (loader == "Fabric") "fabric-loader-$loaderVersion-$gameVersion" else "quilt-loader-$loaderVersion-$gameVersion"
        require(profile.optString("id").startsWith(expectedPrefix)) { "$loader profile ID does not match the selected loader version" }
        val expectedMain = if (loader == "Fabric") {
            setOf("net.fabricmc.loader.impl.launch.knot.KnotClient", "net.fabricmc.loader.launch.knot.KnotClient")
        } else {
            setOf("org.quiltmc.loader.impl.launch.knot.KnotClient")
        }
        require(profile.optString("mainClass") in expectedMain) { "$loader profile contains an unsupported client main class" }
        val libraries = profile.optJSONArray("libraries") ?: error("$loader profile has no libraries")
        require(libraries.length() in 1..MAX_FILES) { "Invalid $loader library count" }
        val verifiedLibraries = JSONArray()
        val seen = HashSet<String>()
        for (index in 0 until libraries.length()) {
            val item = libraries.optJSONObject(index) ?: error("Invalid $loader library entry")
            val coordinate = item.optString("name")
            val parsed = parseMavenCoordinate(coordinate)
            val relative = parsed.first
            require(seen.add(relative)) { "Duplicate $loader library path: $relative" }
            val base = item.optString("url").ifBlank {
                if (loader == "Fabric") "https://maven.fabricmc.net/" else "https://maven.quiltmc.org/repository/release/"
            }
            require(base.startsWith("https://", true)) { "$loader Maven repository must use HTTPS" }
            val normalizedBase = if (base.endsWith("/")) base else "$base/"
            val artifactUrl = normalizedBase + relative
            val checksumText = String(fetch(artifactUrl + ".sha1", 256), Charsets.UTF_8).trim()
            val shaMatch = Regex("^([a-fA-F0-9]{40})(?:\\s+.*)?$").matchEntire(checksumText)
                ?: error("$loader library checksum is invalid: $coordinate")
            val artifact = JSONObject()
                .put("path", relative)
                .put("url", artifactUrl)
                .put("sha1", shaMatch.groupValues[1].lowercase(Locale.ROOT))
                .put("size", -1)
            verifiedLibraries.put(JSONObject()
                .put("name", coordinate)
                .put("url", normalizedBase)
                .put("downloads", JSONObject().put("artifact", artifact)))
        }
        profile.put("vyreVerifiedLibraries", verifiedLibraries)
        return profile
    }

    private fun mergeLoaderProfile(metadata: JSONObject, profile: JSONObject, loader: String, loaderVersion: String) {
        val baseLibraries = metadata.optJSONArray("libraries") ?: JSONArray()
        val mergedLibraries = JSONArray()
        val existing = HashSet<String>()
        for (index in 0 until baseLibraries.length()) {
            val library = baseLibraries.optJSONObject(index) ?: continue
            val path = library.optJSONObject("downloads")?.optJSONObject("artifact")?.optString("path").orEmpty()
            if (path.isNotBlank()) existing.add(path)
            mergedLibraries.put(library)
        }
        val extraLibraries = profile.optJSONArray("vyreVerifiedLibraries") ?: JSONArray()
        for (index in 0 until extraLibraries.length()) {
            val library = extraLibraries.getJSONObject(index)
            val path = library.getJSONObject("downloads").getJSONObject("artifact").getString("path")
            require(existing.add(path)) { "$loader library conflicts with an existing Minecraft library: $path" }
            mergedLibraries.put(library)
        }
        metadata.put("libraries", mergedLibraries)
        metadata.put("mainClass", profile.getString("mainClass"))
        val baseArguments = metadata.optJSONObject("arguments") ?: JSONObject()
        val loaderArguments = profile.optJSONObject("arguments") ?: JSONObject()
        val mergedArguments = JSONObject()
        for (key in setOf("jvm", "game")) {
            val combined = JSONArray()
            val base = baseArguments.optJSONArray(key)
            val extra = loaderArguments.optJSONArray(key)
            if (base != null) for (index in 0 until base.length()) combined.put(base.get(index))
            if (extra != null) for (index in 0 until extra.length()) combined.put(extra.get(index))
            if (base != null || extra != null) mergedArguments.put(key, combined)
        }
        if (mergedArguments.length() > 0) metadata.put("arguments", mergedArguments)
        metadata.put("vyreLoader", JSONObject()
            .put("id", profile.optString("id"))
            .put("type", loader)
            .put("version", loaderVersion)
            .put("mainClass", profile.optString("mainClass")))
    }

    fun installedVersions(): JSONArray {
        val versionsDir = File(appFiles, "instances/default/versions")
        val result = JSONArray()
        if (!versionsDir.isDirectory) return result
        versionsDir.listFiles()?.filter { it.isDirectory }?.sortedBy { it.name }?.forEach { directory ->
            val id = directory.name
            if (File(directory, "$id.jar").isFile && File(directory, "$id.json").isFile) result.put(id)
        }
        return result
    }

    private fun validateDescriptor(url: String, sha1: String, size: Long) {
        require(url.startsWith("https://", true)) { "Minecraft download URL must use HTTPS" }
        val host = URL(url).host.lowercase(Locale.ROOT)
        require(host in allowedHosts) { "Minecraft download host is not allowlisted: $host" }
        require(sha1.matches(Regex("[a-fA-F0-9]{40}"))) { "Minecraft file is missing a valid SHA-1 checksum" }
        require(size == -1L || size in 0..MAX_FILE) { "Minecraft file size exceeds the safety limit" }
    }

    private fun fetch(url: String, limit: Long): ByteArray {
        val connection = openConnection(url)
        try {
            val length = connection.contentLengthLong
            require(length < 0 || length <= limit) { "Minecraft metadata response is too large" }
            val output = ByteArrayOutputStream()
            connection.inputStream.use { input ->
                val buffer = ByteArray(32 * 1024)
                var total = 0L
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    total += read
                    require(total <= limit) { "Minecraft metadata response exceeded its size limit" }
                    output.write(buffer, 0, read)
                }
            }
            return output.toByteArray()
        } finally { connection.disconnect() }
    }

    private fun downloadVerified(url: String, target: File, expectedSha1: String, expectedSize: Long) {
        if (target.isFile && (expectedSize < 0 || target.length() == expectedSize) && sha1(target) == expectedSha1.lowercase(Locale.ROOT)) return
        ensureDirectory(target.parentFile ?: error("Invalid Minecraft target directory"))
        val temp = File(target.parentFile, target.name + ".vyre-part")
        if (temp.exists()) temp.delete()
        val connection = openConnection(url)
        try {
            val length = connection.contentLengthLong
            require(length < 0 || length <= MAX_FILE) { "Minecraft download exceeds the per-file size limit" }
            require(expectedSize < 0 || length < 0 || length == expectedSize) { "Minecraft download size does not match metadata" }
            var total = 0L
            val digest = MessageDigest.getInstance("SHA-1")
            FileOutputStream(temp).use { output ->
                connection.inputStream.use { input ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        total += read
                        require((expectedSize < 0 || total <= expectedSize) && total <= MAX_FILE) { "Minecraft download exceeded declared size" }
                        digest.update(buffer, 0, read)
                        output.write(buffer, 0, read)
                    }
                }
                output.fd.sync()
            }
            require(expectedSize < 0 || total == expectedSize) { "Minecraft download ended before the declared size" }
            require(downloadedTotal + total <= MAX_TOTAL) { "Minecraft installation exceeds the 3 GiB safety limit" }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            require(actual == expectedSha1.lowercase(Locale.ROOT)) { "Minecraft SHA-1 verification failed for ${target.name}" }
            downloadedTotal += total
            if (target.exists() && !target.delete()) error("Could not replace an existing Minecraft file")
            require(temp.renameTo(target)) { "Could not activate verified Minecraft file" }
        } catch (error: Exception) {
            temp.delete()
            throw error
        } finally { connection.disconnect() }
    }

    private fun openConnection(initialUrl: String): HttpURLConnection {
        var current = URL(initialUrl)
        repeat(6) {
            require(current.protocol.equals("https", true)) { "Insecure Minecraft redirect rejected" }
            require(current.host.lowercase(Locale.ROOT) in allowedHosts) { "Minecraft download host is not allowlisted" }
            val connection = (current.openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 20_000
                readTimeout = 45_000
                setRequestProperty("User-Agent", "VYRE-CLIENT/0.1.0 (Android)")
                setRequestProperty("Accept", "*/*")
            }
            val code = connection.responseCode
            if (code in 300..399) {
                val location = connection.getHeaderField("Location") ?: run { connection.disconnect(); error("Minecraft redirect has no destination") }
                val next = URL(current, location)
                connection.disconnect()
                current = next
            } else {
                if (code !in 200..299) {
                    connection.disconnect()
                    error("Minecraft download failed (HTTP $code)")
                }
                return connection
            }
        }
        error("Minecraft download exceeded the redirect limit")
    }

    private fun parseMavenCoordinate(coordinate: String): Pair<String, String> {
        require(coordinate.isNotBlank() && coordinate.length <= 300) { "Invalid legacy library coordinate" }
        val extensionSplit = coordinate.split("@", limit = 2)
        val extension = if (extensionSplit.size == 2) extensionSplit[1] else "jar"
        require(extension.matches(Regex("[A-Za-z0-9]{1,10}"))) { "Invalid legacy library extension" }
        val parts = extensionSplit[0].split(":")
        require(parts.size in 3..4 && parts.all { it.isNotBlank() && !it.contains("..") }) {
            "Unsupported legacy library coordinate"
        }
        val groupPath = parts[0].replace('.', '/')
        require(groupPath.split('/').all { it.matches(Regex("[A-Za-z0-9_-]+")) }) { "Invalid Maven group path" }
        val artifact = parts[1]
        val version = parts[2]
        require(artifact.matches(Regex("[A-Za-z0-9_.+-]+")) && version.matches(Regex("[A-Za-z0-9_.+-]+"))) {
            "Invalid Maven artifact coordinate"
        }
        val classifier = if (parts.size == 4) "-${parts[3]}" else ""
        val filename = "$artifact-$version$classifier.$extension"
        val path = "$groupPath/$artifact/$version/$filename"
        return Pair(safeRelative(path), path)
    }

    private fun safeRelative(value: String): String {
        require(value.isNotBlank() && !value.startsWith("/") && !value.contains('\\') &&
            value.split('/').all { it.isNotBlank() && it != "." && it != ".." && !it.contains(':') }) {
            "Unsafe path in Minecraft metadata"
        }
        return value
    }

    private fun safeSegment(value: String): String {
        require(value.matches(Regex("[A-Za-z0-9._-]{1,100}"))) { "Unsafe Minecraft metadata path segment" }
        return value
    }

    private fun ensureDirectory(directory: File) {
        require(directory.mkdirs() || directory.isDirectory) { "Could not create Minecraft storage directory" }
        val canonical = directory.canonicalFile
        val base = appFiles.canonicalFile
        require(canonical.path == base.path || canonical.path.startsWith(base.path + File.separator)) {
            "Minecraft storage path escaped VYRE private storage"
        }
    }

    private fun writeAtomically(target: File, bytes: ByteArray) {
        ensureDirectory(target.parentFile ?: error("Invalid metadata directory"))
        val temp = File(target.parentFile, target.name + ".vyre-part")
        FileOutputStream(temp).use { it.write(bytes); it.fd.sync() }
        if (target.exists() && !target.delete()) error("Could not replace Minecraft metadata")
        require(temp.renameTo(target)) { "Could not save Minecraft metadata" }
    }

    private fun sha1(file: File): String {
        val digest = MessageDigest.getInstance("SHA-1")
        file.inputStream().use { input ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
