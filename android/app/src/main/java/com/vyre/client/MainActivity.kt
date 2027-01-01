package com.vyre.client

import android.annotation.SuppressLint
import android.app.Activity
import android.widget.Button
import android.widget.FrameLayout
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.provider.OpenableColumns
import android.os.Bundle
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebSettings
import android.webkit.CookieManager
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.Executors
import java.util.zip.ZipFile

class MainActivity : Activity() {
    private lateinit var web: WebView
    private var engineSurface: VyreEngineSurface? = null
    private lateinit var displayController: VyreAndroidDisplayController
    private var previewActive = false
    @Volatile private var selectedMinecraftVersion: String? = null
    private val nativeWindowBridge = VyreAndroidWindowBridge()
    internal val vyreInputBridge = VyreInputBridge { event -> nativeWindowBridge.enqueueInput(event) }
    private val engineCore = VyreEngineCore(vyreInputBridge)
    private var inputOverlay: VyreInputOverlayView? = null
    private val worker = Executors.newSingleThreadExecutor()
    private var pendingContentCallback: String? = null
    private var pendingContentTarget: String? = null
    private val contentPickerRequest = 4107

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        displayController = VyreAndroidDisplayController(this)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        // The launcher UI is served only through WebViewAssetLoader. Never expose
        // device files or content-provider URIs to web content.
        web.settings.allowFileAccess = false
        web.settings.allowContentAccess = false
        web.settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        web.settings.safeBrowsingEnabled = true
        web.settings.setSupportMultipleWindows(false)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        WebView.setWebContentsDebuggingEnabled(false)
        web.settings.allowFileAccessFromFileURLs = false
        web.settings.allowUniversalAccessFromFileURLs = false
        web.settings.javaScriptCanOpenWindowsAutomatically = false
        web.webChromeClient = WebChromeClient()
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != "appassets.androidplatform.net" ||
                    !request.url.path.orEmpty().startsWith("/assets/www/")
        }
        web.addJavascriptInterface(AndroidBridge(), "vyreAndroid")
        setContentView(web)
        hideNavigationBar()
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    /** Physical keyboard input is routed into the same bounded queue as touch controls. */
    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (previewActive) {
            val glfw = androidKeyToGlfw(keyCode)
            if (glfw != null) {
                vyreInputBridge.hardwareKeyDown(glfw, (event?.repeatCount ?: 0) > 0)
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent?): Boolean {
        if (previewActive) {
            val glfw = androidKeyToGlfw(keyCode)
            if (glfw != null) {
                vyreInputBridge.hardwareKeyUp(glfw)
                return true
            }
        }
        return super.onKeyUp(keyCode, event)
    }

    /** Route physical mouse buttons into the same native queue as touch controls. */
    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
        if (previewActive && event.source and android.view.InputDevice.SOURCE_MOUSE == android.view.InputDevice.SOURCE_MOUSE) {
            val button = when (event.actionMasked) {
                MotionEvent.ACTION_BUTTON_PRESS, MotionEvent.ACTION_BUTTON_RELEASE -> when (event.actionButton) {
                    MotionEvent.BUTTON_PRIMARY -> 0
                    MotionEvent.BUTTON_SECONDARY -> 1
                    MotionEvent.BUTTON_TERTIARY -> 2
                    MotionEvent.BUTTON_BACK -> 3
                    MotionEvent.BUTTON_FORWARD -> 4
                    else -> -1
                }
                else -> -1
            }
            if (button >= 0) {
                if (event.actionMasked == MotionEvent.ACTION_BUTTON_PRESS) {
                    vyreInputBridge.hardwareMouseDown(button)
                } else {
                    vyreInputBridge.hardwareMouseUp(button)
                }
                return true
            }
            when (event.actionMasked) {
                MotionEvent.ACTION_HOVER_MOVE, MotionEvent.ACTION_MOVE -> {
                    nativeWindowBridge.enqueuePointerMotion(event.x, event.y)
                    return true
                }
                MotionEvent.ACTION_SCROLL -> {
                    nativeWindowBridge.enqueueScroll(
                        event.getAxisValue(MotionEvent.AXIS_HSCROLL),
                        event.getAxisValue(MotionEvent.AXIS_VSCROLL)
                    )
                    return true
                }
            }
        }
        return super.dispatchGenericMotionEvent(event)
    }

    private fun androidKeyToGlfw(keyCode: Int): Int? = when (keyCode) {
        in KeyEvent.KEYCODE_A..KeyEvent.KEYCODE_Z -> 65 + (keyCode - KeyEvent.KEYCODE_A)
        in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 -> 48 + (keyCode - KeyEvent.KEYCODE_0)
        KeyEvent.KEYCODE_SPACE -> 32
        KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> 257
        KeyEvent.KEYCODE_TAB -> 258
        KeyEvent.KEYCODE_DEL -> 259
        KeyEvent.KEYCODE_ESCAPE -> 256
        KeyEvent.KEYCODE_FORWARD_DEL -> 261
        KeyEvent.KEYCODE_DPAD_RIGHT -> 262
        KeyEvent.KEYCODE_DPAD_LEFT -> 263
        KeyEvent.KEYCODE_DPAD_DOWN -> 264
        KeyEvent.KEYCODE_DPAD_UP -> 265
        KeyEvent.KEYCODE_PAGE_UP -> 266
        KeyEvent.KEYCODE_PAGE_DOWN -> 267
        KeyEvent.KEYCODE_MOVE_HOME -> 268
        KeyEvent.KEYCODE_MOVE_END -> 269
        KeyEvent.KEYCODE_INSERT -> 260
        KeyEvent.KEYCODE_SHIFT_LEFT -> 340
        KeyEvent.KEYCODE_SHIFT_RIGHT -> 344
        KeyEvent.KEYCODE_CTRL_LEFT -> 341
        KeyEvent.KEYCODE_CTRL_RIGHT -> 345
        KeyEvent.KEYCODE_ALT_LEFT -> 342
        KeyEvent.KEYCODE_ALT_RIGHT -> 346
        KeyEvent.KEYCODE_F1 -> 290
        KeyEvent.KEYCODE_F2 -> 291
        KeyEvent.KEYCODE_F3 -> 292
        KeyEvent.KEYCODE_F4 -> 293
        KeyEvent.KEYCODE_F5 -> 294
        KeyEvent.KEYCODE_F6 -> 295
        KeyEvent.KEYCODE_F7 -> 296
        KeyEvent.KEYCODE_F8 -> 297
        KeyEvent.KEYCODE_F9 -> 298
        KeyEvent.KEYCODE_F10 -> 299
        KeyEvent.KEYCODE_F11 -> 300
        KeyEvent.KEYCODE_F12 -> 301
        else -> null
    }

    @Deprecated("Deprecated in Android API; retained for broad device compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != contentPickerRequest) return
        val callbackId = pendingContentCallback ?: return
        val target = pendingContentTarget ?: return
        pendingContentCallback = null
        pendingContentTarget = null
        if (resultCode != RESULT_OK || data == null) {
            dispatch(callbackId, false, "File selection cancelled")
            return
        }
        val uris = mutableListOf<Uri>()
        data.clipData?.let { clip -> for (index in 0 until clip.itemCount) uris.add(clip.getItemAt(index).uri) }
        if (uris.isEmpty()) data.data?.let(uris::add)
        worker.execute {
            try {
                val result = AndroidLocalContentImporter(this@MainActivity).import(uris, target)
                dispatch(callbackId, true, result.toString())
            } catch (error: Exception) {
                dispatch(callbackId, false, error.message ?: "Android file import failed")
            }
        }
    }

    /** Prevent stuck keys/buttons when Android sends the preview to the background. */
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideNavigationBar()
        if (!hasFocus && previewActive) {
            vyreInputBridge.releaseAll()
            inputOverlay?.releasePressedControls()
        }
    }

    /** Keep Android's three-button navigation bar hidden; users can reveal it with an edge swipe. */
    @Suppress("DEPRECATION")
    private fun hideNavigationBar() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(android.view.WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior =
                    android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = (
                android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                )
        }
    }

    override fun onPause() {
        engineCore.pause()
        vyreInputBridge.releaseAll()
        engineSurface?.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        hideNavigationBar()
        engineCore.resume()
        if (previewActive && engineSurface != null) engineSurface?.onResume()
    }

    override fun onDestroy() {
        engineCore.stop()
        vyreInputBridge.releaseAll()
        engineSurface?.onPause()
        displayController.restoreLauncherDisplay()
        worker.shutdownNow()
        web.removeJavascriptInterface("vyreAndroid")
        web.destroy()
        super.onDestroy()
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun getCapabilities(): String = JSONObject()
            .put("available", true).put("platform", "android")
            .put("modpackImport", true).put("localContentImport", true).put("controlLayoutEditor", true)
            .put("nativeInputOverlay", true).put("touchJoystick", true).put("touchCameraLook", true).put("keyboardMouseEventBridge", true)
            .put("nativeWindowBridge", true).put("nativeInputQueue", true)
            .put("glfwRuntime", false).put("lwjglRuntime", false)
            .put("minecraftInputConnected", false).put("hardwareKeyboardInput", true).put("androidGameRuntime", false).put("renderingBridge", false)
            .put("gameFiles", true).put("androidGameFileInstall", true).put("launchBootstrap", true)
            .put("javaRuntime", true).put("androidJavaRuntimeInstall", true).put("launch", false)
            .put("microsoftAuth", false).put("elyByAuth", false)
            .put("fabricLaunch", false).put("quiltLaunch", false)
            .put("forgeLaunch", false).put("neoForgeLaunch", false)
            .put("enginePreview", true).put("glesVersion", 2).put("androidGlesBackend", true)
            .put("displayCompatibility", true).put("windowLifecycle", true).put("displayDiagnostics", true)
            .put("runtimeDiagnostics", true).put("deviceAbi", Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown").toString()

        @JavascriptInterface
        fun openVyreEnginePreview(callbackId: String) {
            startEnginePreview(DEFAULT_CONTROL_LAYOUT_JSON, callbackId)
        }

        @JavascriptInterface
        fun openVyreEnginePreviewWithControls(layoutJson: String, callbackId: String) {
            startEnginePreview(layoutJson, callbackId)
        }

        @JavascriptInterface
        fun closeVyreEnginePreview(callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            runOnUiThread {
                closeEnginePreview()
                dispatch(callbackId, true, "VYRE renderer preview closed")
            }
        }

        @JavascriptInterface
        fun getAndroidDisplayDiagnostics(): String = JSONObject()
            .put("display", displayController.diagnostics())
            .put("surface", engineSurface?.diagnostics()?.toString() ?: "{}")
            .toString()

        /** Resolve compatibility without claiming that version is playable. */
        @JavascriptInterface
        fun getAndroidRendererCompatibility(versionId: String): String {
            if (!versionId.matches(Regex("1\\.[0-9]+(?:\\.[0-9]+)?(?:[-+][A-Za-z0-9._-]+)?|[2-9][0-9]*(?:\\.[0-9]+){0,2}(?:[-+][A-Za-z0-9._-]+)?"))) {
                return JSONObject().put("rendererReady", false)
                    .put("reason", "Invalid Minecraft version identifier").toString()
            }
            return VyreUniversalRenderer.resolve(versionId).toJson().toString()
        }

        /** Select a target version for the active GL host; this does not launch Minecraft. */
        @JavascriptInterface
        fun selectAndroidRendererVersion(versionId: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            if (!versionId.matches(Regex("1\\.[0-9]+(?:\\.[0-9]+)?(?:[-+][A-Za-z0-9._-]+)?|[2-9][0-9]*(?:\\.[0-9]+){0,2}(?:[-+][A-Za-z0-9._-]+)?"))) {
                dispatch(callbackId, false, "Invalid Minecraft version identifier")
                return
            }
            selectedMinecraftVersion = versionId
            runOnUiThread {
                val surface = engineSurface
                if (surface == null || !previewActive) {
                    dispatch(callbackId, true, JSONObject()
                        .put("selectedVersion", versionId)
                        .put("profile", VyreUniversalRenderer.resolve(versionId).toJson())
                        .put("attached", false)
                        .put("message", "Version selection saved; open the renderer preview to route it").toString())
                } else {
                    surface.selectMinecraftVersion(versionId)
                    surface.queueEvent {
                        val diagnostics = surface.diagnostics()
                        runOnUiThread {
                            dispatch(callbackId, true, JSONObject()
                                .put("selectedVersion", versionId)
                                .put("profile", VyreUniversalRenderer.resolve(versionId).toJson())
                                .put("surface", diagnostics)
                                .put("attached", diagnostics.optJSONObject("rendererHost")?.optBoolean("minecraftRenderingIntegrated") == true)
                                .toString())
                        }
                    }
                }
            }
        }

        @JavascriptInterface
        fun getAndroidInputDiagnostics(): String = JSONObject().put("input", vyreInputBridge.diagnostics())
            .put("nativeWindow", nativeWindowBridge.diagnostics())
            .put("engine", engineCore.diagnostics()).toString()

        @JavascriptInterface
        fun getAndroidRuntimeEnvironment(): String {
            val root = File(filesDir, "instances/default")
            val storageReady = try {
                if (!root.exists()) root.mkdirs()
                root.isDirectory && root.canonicalPath.startsWith(filesDir.canonicalPath + File.separator)
            } catch (_: Exception) { false }
            return AndroidJavaRuntimeInstaller(filesDir).status()
                .put("sdkInt", Build.VERSION.SDK_INT)
                .put("primaryAbi", Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown")
                .put("privateStorageReady", storageReady)
                .put("minecraftFilesInstalled", AndroidMinecraftInstaller(filesDir).installedVersions().length() > 0)
                .put("installedMinecraftVersions", AndroidMinecraftInstaller(filesDir).installedVersions())
                .put("rendererReady", false)
                .put("nativeStack", VyreAndroidNativeRuntime(this@MainActivity).diagnostics(selectedMinecraftVersion))
                .put("sdl3RuntimeProbe", nativeWindowBridge.probeSdl3Runtime())
                .put("inputBridgeReady", true)
                .put("minecraftInputConnected", false)
                .put("hardwareKeyboardInput", true)
                .put("launchReady", false)
                .put("status", "runtime-installer-available")
                .toString()
        }
        @JavascriptInterface
        fun installAndroidJavaRuntime(majorVersion: Int, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = AndroidJavaRuntimeInstaller(filesDir).install(majorVersion)
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Android Java runtime installation failed")
                }
            }
        }

        @JavascriptInterface
        fun prepareAndroidMinecraftLaunch(versionId: String, playerName: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = VyreAndroidGameBootstrap(this@MainActivity, filesDir, VyreAndroidNativeRuntime(this@MainActivity)).prepare(versionId, playerName)
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Minecraft launch preparation failed")
                }
            }
        }

        @JavascriptInterface
        fun prepareAndroidMinecraftLaunchWithMemory(versionId: String, playerName: String, requestedMemoryMb: Int, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = VyreAndroidGameBootstrap(this@MainActivity, filesDir, VyreAndroidNativeRuntime(this@MainActivity))
                        .prepare(versionId, playerName, requestedMemoryMb)
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Minecraft launch preparation failed")
                }
            }
        }

        @JavascriptInterface
        fun installMinecraftVersion(versionId: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = AndroidMinecraftInstaller(filesDir).install(versionId)
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Minecraft game file installation failed")
                }
            }
        }

        @JavascriptInterface
        fun installMinecraftVersionWithLoader(versionId: String, loader: String, loaderVersion: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            if (loader !in setOf("Vanilla", "Fabric", "Quilt")) {
                dispatch(callbackId, false, "Android file provisioning supports Vanilla, Fabric and Quilt only")
                return
            }
            worker.execute {
                try {
                    val result = AndroidMinecraftInstaller(filesDir).install(
                        versionId, loader, loaderVersion.takeIf { it.isNotBlank() }
                    )
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Minecraft loader installation failed")
                }
            }
        }

        @JavascriptInterface
        fun getAndroidJavaRuntimeStatus(callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = AndroidJavaRuntimeInstaller(filesDir).status()
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Could not read Android Java runtime status")
                }
            }
        }

        @JavascriptInterface
        fun pickAndImportLocalContent(targetDirectory: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            if (targetDirectory !in setOf("mods", "resourcepacks", "shaderpacks")) {
                dispatch(callbackId, false, "Unsupported content folder")
                return
            }
            runOnUiThread {
                if (pendingContentCallback != null) {
                    dispatch(callbackId, false, "Another file selection is already open")
                    return@runOnUiThread
                }
                pendingContentCallback = callbackId
                pendingContentTarget = targetDirectory
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                }
                try { startActivityForResult(intent, contentPickerRequest) }
                catch (error: Exception) {
                    pendingContentCallback = null
                    pendingContentTarget = null
                    dispatch(callbackId, false, "Android file picker is unavailable")
                }
            }
        }

        @JavascriptInterface
        fun listInstalledContent(targetDirectory: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = AndroidLocalContentImporter(this@MainActivity).list(targetDirectory)
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Could not list installed content")
                }
            }
        }

        @JavascriptInterface
        fun setModEnabled(filename: String, enabled: Boolean, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = AndroidLocalContentImporter(this@MainActivity).setModEnabled(filename, enabled)
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Could not change mod state")
                }
            }
        }

        @JavascriptInterface
        fun importModrinthModpack(url: String, filename: String, sha512: String, callbackId: String) {
            if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
            worker.execute {
                try {
                    val result = AndroidModpackImporter(filesDir).import(url, filename, sha512)
                    dispatch(callbackId, true, result.toString())
                } catch (error: Exception) {
                    dispatch(callbackId, false, error.message ?: "Android modpack import failed")
                }
            }
        }
    }

    private fun startEnginePreview(layoutJson: String, callbackId: String) {
        if (!callbackId.matches(Regex("[A-Za-z0-9_-]{1,80}"))) return
        runOnUiThread {
            try {
                val layout = VyreControlLayoutValidator.parse(layoutJson)
                val surface = engineSurface ?: VyreEngineSurface(this@MainActivity, nativeWindowBridge).also { engineSurface = it }
                selectedMinecraftVersion?.let(surface::selectMinecraftVersion)
                displayController.enterGameDisplay(landscape = true)
                previewActive = true
                val container = FrameLayout(this@MainActivity)
                container.addView(surface, FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
                ))
                inputOverlay?.releasePressedControls()
                inputOverlay = VyreInputOverlayView(this@MainActivity, layout, vyreInputBridge)
                container.addView(inputOverlay, FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT
                ))
                val backButton = Button(this@MainActivity).apply {
                    text = "BACK TO VYRE"
                    setOnClickListener { closeEnginePreview() }
                }
                val buttonParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.TOP or Gravity.END
                ).apply { setMargins(24, 24, 24, 24) }
                container.addView(backButton, buttonParams)
                setContentView(container)
                surface.onResume()
                dispatch(callbackId, true, JSONObject()
                    .put("renderer", "VYRE GLES2 preview")
                    .put("surfaceReady", surface.diagnostics().optBoolean("surfaceReady"))
                    .put("display", displayController.diagnostics())
                    .put("surface", surface.diagnostics())
                    .put("input", vyreInputBridge.diagnostics())
                    .put("controls", layout.getJSONArray("controls").length())
                    .put("minecraftRendering", false)
                    .put("minecraftInputConnected", false)
                    .put("message", "Native renderer preview with editable touch buttons, movement joystick and camera-look gesture surface started. Events are queued for a future VYRE game backend; Minecraft gameplay is not connected yet.").toString())
            } catch (error: Exception) {
                previewActive = false
                vyreInputBridge.releaseAll()
                inputOverlay = null
                displayController.restoreLauncherDisplay()
                engineSurface?.onPause()
                setContentView(web)
                dispatch(callbackId, false, error.message ?: "Could not start VYRE renderer/input preview")
            }
        }
    }

    private fun closeEnginePreview() {
        inputOverlay?.releasePressedControls()
        inputOverlay = null
        vyreInputBridge.releaseAll()
        engineSurface?.onPause()
        previewActive = false
        displayController.restoreLauncherDisplay()
        setContentView(web)
    }

    @Deprecated("Deprecated in Android API; retained for broad device compatibility")
    override fun onBackPressed() {
        if (previewActive) closeEnginePreview() else super.onBackPressed()
    }

    private val DEFAULT_CONTROL_LAYOUT_JSON = """{"schemaVersion":1,"id":"vyre-default","name":"VYRE Default","opacity":0.78,"controls":[{"id":"forward","label":"W","binding":"W","x":14,"y":57,"w":10,"h":10},{"id":"left","label":"A","binding":"A","x":4,"y":69,"w":10,"h":10},{"id":"back","label":"S","binding":"S","x":14,"y":69,"w":10,"h":10},{"id":"right","label":"D","binding":"D","x":24,"y":69,"w":10,"h":10},{"id":"jump","label":"SPACE","binding":"SPACE","x":25,"y":84,"w":20,"h":9},{"id":"sneak","label":"SHIFT","binding":"SHIFT","x":4,"y":84,"w":18,"h":9},{"id":"inventory","label":"E","binding":"E","x":88,"y":62,"w":9,"h":9},{"id":"drop","label":"Q","binding":"Q","x":78,"y":62,"w":9,"h":9},{"id":"attack","label":"LMB","binding":"MOUSE_LEFT","x":80,"y":36,"w":16,"h":12},{"id":"use","label":"RMB","binding":"MOUSE_RIGHT","x":80,"y":51,"w":16,"h":12},{"id":"sprint","label":"CTRL","binding":"CTRL","x":4,"y":91,"w":18,"h":8}]}"""
    private fun dispatch(id: String, success: Boolean, value: String) {
        val payload = JSONObject().put("success", success).put("value", value)
        runOnUiThread {
            val script = "window.__vyreAndroidResolve && window.__vyreAndroidResolve(" +
                JSONObject.quote(id) + ", " + payload.toString() + ");"
            web.evaluateJavascript(script, null)
        }
    }
}

private class AndroidModpackImporter(private val appFiles: File) {
    companion object {
        private const val MAX_ARCHIVE = 512L * 1024 * 1024
        private const val MAX_ENTRY = 256L * 1024 * 1024
        private const val MAX_TOTAL = 1024L * 1024 * 1024
        private val hosts = setOf("cdn.modrinth.com", "modrinth.com", "github.com",
            "objects.githubusercontent.com", "raw.githubusercontent.com", "release-assets.githubusercontent.com",
            "edge.forgecdn.net", "mediafilez.forgecdn.net", "media.forgecdn.net")
    }

    fun import(url: String, filename: String, sha512: String): JSONObject {
        require(filename.matches(Regex("[A-Za-z0-9][A-Za-z0-9._+-]{0,180}\\.mrpack", RegexOption.IGNORE_CASE))) {
            "Invalid modpack filename"
        }
        require(sha512.matches(Regex("[a-fA-F0-9]{128}"))) { "A valid SHA-512 hash is required" }
        val root = File(appFiles, "instances/default")
        val packDir = File(root, "modpacks")
        ensureDirectory(root)
        ensureDirectory(packDir)
        val archive = File(packDir, filename)
        download(url, archive, MAX_ARCHIVE)
        require(hash(archive, "SHA-512") == sha512.lowercase(Locale.ROOT)) {
            "Modpack archive SHA-512 verification failed"
        }

        ZipFile(archive).use { zip ->
            val entries = HashMap<String, java.util.zip.ZipEntry>()
            var total = 0L
            val enumeration = zip.entries()
            var count = 0
            while (enumeration.hasMoreElements()) {
                val entry = enumeration.nextElement()
                require(++count <= 10000) { "Modpack contains too many ZIP entries" }
                val name = safePath(entry.name.removeSuffix("/"))
                if (name.isEmpty()) continue
                val key = name.lowercase(Locale.ROOT)
                require(!entries.containsKey(key)) { "Modpack contains duplicate ZIP paths" }
                if (!entry.isDirectory) {
                    require(entry.size in 0..MAX_ENTRY) { "Modpack contains an oversized ZIP entry" }
                    total += entry.size
                    require(total <= MAX_TOTAL) { "Modpack expands beyond the allowed size limit" }
                }
                entries[key] = entry
            }
            val manifestEntry = entries["modrinth.index.json"]
                ?: throw IllegalArgumentException("This is not a valid Modrinth .mrpack archive")
            require(manifestEntry.size in 0..(2 * 1024 * 1024).toLong()) { "Modpack manifest is too large" }
            val manifestText = zip.getInputStream(manifestEntry).use { input -> input.readBytes().toString(Charsets.UTF_8) }
            val manifest = JSONObject(manifestText)
            require(manifest.optInt("formatVersion") == 1 && manifest.optString("game") == "minecraft") {
                "Unsupported Modrinth modpack format"
            }
            val dependencies = manifest.getJSONObject("dependencies")
            val gameVersion = dependencies.getString("minecraft")
            require(gameVersion.matches(Regex("[A-Za-z0-9][A-Za-z0-9._+-]{0,127}"))) { "Invalid Minecraft version" }
            val overrides = safePath(manifest.getString("overrides")) + "/"
            val installed = ArrayList<String>()
            var skipped = 0
            val files = manifest.getJSONArray("files")
            require(files.length() <= 2000) { "Modpack contains too many file dependencies" }

            for (index in 0 until files.length()) {
                val item = files.getJSONObject(index)
                val client = item.optJSONObject("env")?.optString("client", "required") ?: "required"
                if (client == "optional" || client == "unsupported") { if (client == "optional") skipped++; continue }
                require(client == "required") { "Unsupported client file requirement" }
                val relative = safePath(item.getString("path"))
                val expected = item.getJSONObject("hashes").getString("sha1").lowercase(Locale.ROOT)
                require(expected.matches(Regex("[a-f0-9]{40}"))) { "Invalid mod dependency SHA-1" }
                val sources = item.getJSONArray("downloads")
                require(sources.length() in 1..20) { "Mod dependency has no download source" }
                val destination = safeDestination(root, relative)
                if (destination.exists()) {
                    require(destination.isFile && !destination.isSymbolicLink()) { "Mod destination is unsafe" }
                    require(hash(destination, "SHA-1") == expected) { "An existing mod file conflicts with the modpack: " + relative }
                    skipped++
                    continue
                }
                ensureDirectory(destination.parentFile!!)
                val temporary = File(destination.parentFile, destination.name + ".vyre-part")
                var installedFile = false
                var lastError: Exception? = null
                for (sourceIndex in 0 until sources.length()) {
                    try {
                        download(sources.getString(sourceIndex), temporary, MAX_ENTRY)
                        require(hash(temporary, "SHA-1") == expected) { "Mod dependency SHA-1 verification failed" }
                        require(temporary.renameTo(destination)) { "Could not finalize mod dependency file" }
                        installedFile = true
                        installed.add(relative)
                        break
                    } catch (error: Exception) {
                        temporary.delete()
                        lastError = error
                    }
                }
                if (!installedFile) throw IllegalStateException("Could not download verified mod file: " + relative, lastError)
            }

            val zipEntries = zip.entries()
            while (zipEntries.hasMoreElements()) {
                val entry = zipEntries.nextElement()
                if (entry.isDirectory || !entry.name.startsWith(overrides)) continue
                val relative = safePath(entry.name.removePrefix(overrides))
                val destination = safeDestination(root, relative)
                if (destination.exists()) {
                    require(destination.isFile && !destination.isSymbolicLink()) { "Modpack override destination is unsafe" }
                    skipped++
                    continue
                }
                ensureDirectory(destination.parentFile!!)
                val temporary = File(destination.parentFile, destination.name + ".vyre-part")
                zip.getInputStream(entry).use { input ->
                    FileOutputStream(temporary).use { output ->
                        val buffer = ByteArray(8192)
                        var size = 0L
                        while (true) {
                            val read = input.read(buffer)
                            if (read < 0) break
                            size += read
                            require(size <= MAX_ENTRY) { "Modpack override exceeds size limit" }
                            output.write(buffer, 0, read)
                        }
                    }
                }
                require(temporary.renameTo(destination)) { "Could not finalize modpack config file" }
                installed.add(relative)
            }
            return JSONObject().put("name", manifest.optString("name", filename))
                .put("gameVersion", gameVersion)
                .put("loader", when {
                    dependencies.has("fabric-loader") -> "Fabric"
                    dependencies.has("quilt-loader") -> "Quilt"
                    dependencies.has("forge") || dependencies.has("neoforge") -> "Forge/NeoForge (not playable yet)"
                    else -> "Vanilla"
                })
                .put("installedFiles", installed.size).put("skippedFiles", skipped)
                .put("playable", false)
                .put("message", "Modpack files imported to Android storage. Android Java runtime and Minecraft launch support are still in development.")
        }
    }

    private fun safePath(value: String): String {
        require(value.isNotBlank() && !value.startsWith("/") && !value.contains('\\')) { "Unsafe modpack file path" }
        require(value.split("/").all { part ->
            part.isNotBlank() && part != "." && part != ".." && !part.endsWith(".") && !part.endsWith(" ") &&
                !part.contains(Regex("[<>:\"|?*\\u0000-\\u001f]")) &&
                !part.matches(Regex("(?i)(con|prn|aux|nul|com[1-9]|lpt[1-9])(\\..*)?"))
        }) { "Unsafe modpack file path" }
        return value
    }

    private fun safeDestination(root: File, relative: String): File {
        val destination = File(root, relative).canonicalFile
        require(destination.path.startsWith(root.canonicalPath + File.separator)) { "Modpack path escapes its instance" }
        return destination
    }

    private fun ensureDirectory(directory: File) {
        if (directory.exists()) require(directory.isDirectory && !directory.isSymbolicLink()) { "Android modpack directory is unsafe" }
        else require(directory.mkdirs()) { "Could not create Android modpack directory" }
    }

    private fun File.isSymbolicLink(): Boolean = try { canonicalFile.path != absoluteFile.path } catch (_: Exception) { true }

    private fun hash(file: File, algorithm: String): String {
        val digest = MessageDigest.getInstance(algorithm)
        file.inputStream().buffered().use { input ->
            val buffer = ByteArray(65536)
            while (true) { val read = input.read(buffer); if (read < 0) break; digest.update(buffer, 0, read) }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    private fun download(source: String, destination: File, maxBytes: Long) {
        var current = URL(source)
        for (redirect in 0..5) {
            require(current.protocol == "https" && current.host.lowercase(Locale.ROOT) in hosts && current.userInfo == null) {
                "Modpack download URL is not trusted"
            }
            val connection = current.openConnection() as HttpURLConnection
            connection.connectTimeout = 15000
            connection.readTimeout = 30000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("User-Agent", "VYRE-CLIENT-Android")
            try {
                val status = connection.responseCode
                if (status in 300..399) {
                    require(redirect < 5) { "Too many download redirects" }
                    current = URL(current, connection.getHeaderField("Location") ?: error("Invalid download redirect"))
                    continue
                }
                require(status in 200..299) { "Modpack download failed (HTTP " + status + ")" }
                val length = connection.contentLengthLong
                require(length in 1..maxBytes) { "Modpack download has an unsafe or oversized length" }
                destination.parentFile?.let { ensureDirectory(it) }
                FileOutputStream(destination).use { output ->
                    BufferedInputStream(connection.inputStream).use { input ->
                        val buffer = ByteArray(65536)
                        var total = 0L
                        while (true) {
                            val read = input.read(buffer)
                            if (read < 0) break
                            total += read
                            require(total <= maxBytes && total <= length) { "Modpack download exceeded its declared size" }
                            output.write(buffer, 0, read)
                        }
                        require(total == length) { "Modpack download was truncated" }
                    }
                }
                return
            } finally { connection.disconnect() }
        }
        throw IllegalStateException("Could not download modpack")
    }
}

private class AndroidLocalContentImporter(private val activity: Activity) {
    companion object {
        private const val MAX_FILE = 128L * 1024 * 1024
        private const val MAX_FILES = 20
    }

    fun import(uris: List<Uri>, target: String): JSONObject {
        require(target in setOf("mods", "resourcepacks", "shaderpacks")) { "Unsupported content folder" }
        require(uris.isNotEmpty() && uris.size <= MAX_FILES) { "Choose between 1 and 20 files" }
        val expectedExtension = if (target == "mods") ".jar" else ".zip"
        val root = File(activity.filesDir, "instances/default")
        ensureDirectory(root)
        val directory = File(root, target)
        ensureDirectory(directory)
        val seen = HashSet<String>()
        val created = ArrayList<File>()
        val imported = ArrayList<String>()
        try {
            for (uri in uris) {
                val name = displayName(uri)
                require(name.matches(Regex("[A-Za-z0-9][A-Za-z0-9._+() -]{0,180}"))) { "Invalid file name: $name" }
                require(name.lowercase(Locale.ROOT).endsWith(expectedExtension)) {
                    "Only $expectedExtension files are allowed in $target"
                }
                require(seen.add(name.lowercase(Locale.ROOT))) { "Duplicate file selected: $name" }
                val destination = File(directory, name)
                require(!destination.exists()) { "File already exists; refusing to overwrite: $name" }
                val temporary = File(directory, ".$name.vyre-part")
                require(!temporary.exists()) { "Temporary import file already exists" }
                val input = activity.contentResolver.openInputStream(uri)
                    ?: throw IllegalArgumentException("Could not open selected file: $name")
                input.use { source ->
                    FileOutputStream(temporary).use { output ->
                        val buffer = ByteArray(65536)
                        var total = 0L
                        while (true) {
                            val count = source.read(buffer)
                            if (count < 0) break
                            total += count
                            require(total in 1..MAX_FILE) { "File is empty or exceeds 128 MB: $name" }
                            output.write(buffer, 0, count)
                        }
                    }
                }
                require(temporary.length() in 1..MAX_FILE) { "File is empty or exceeds 128 MB: $name" }
                require(!destination.exists() && temporary.renameTo(destination)) {
                    "Could not safely save selected file: $name"
                }
                created.add(destination)
                imported.add(name)
            }
        } catch (error: Exception) {
            created.forEach { it.delete() }
            throw error
        }
        return JSONObject().put("imported", imported.size).put("targetDirectory", target)
            .put("files", org.json.JSONArray(imported))
            .put("message", "Files copied to VYRE's private Android instance storage. Minecraft launch support is still in development.")
    }

    fun list(target: String): JSONObject {
        require(target in setOf("mods", "resourcepacks", "shaderpacks", "modpacks")) { "Unsupported content folder" }
        val root = File(activity.filesDir, "instances/default").canonicalFile
        val directory = File(root, target)
        if (!directory.exists()) return JSONObject().put("targetDirectory", target).put("files", org.json.JSONArray())
        val canonical = directory.canonicalFile
        require(canonical.path.startsWith(root.path + File.separator) && directory.isDirectory && !directory.isSymbolicLink()) {
            "Content directory is unsafe"
        }
        val files = directory.listFiles()?.filter { file -> file.isFile && !file.isSymbolicLink() && !file.name.startsWith(".") && (target != "mods" || file.name.endsWith(".jar", true) || file.name.endsWith(".jar.disabled", true)) }?.sortedBy { it.name.lowercase(Locale.ROOT) } ?: emptyList()
        val rows = org.json.JSONArray()
        files.forEach { file ->
            val disabled = target == "mods" && file.name.endsWith(".jar.disabled", true)
            rows.put(JSONObject().put("filename", file.name).put("enabled", !disabled).put("size", file.length()).put("type", target))
        }
        return JSONObject().put("targetDirectory", target).put("files", rows)
    }

    fun setModEnabled(filename: String, enabled: Boolean): JSONObject {
        require(filename.matches(Regex("[A-Za-z0-9][A-Za-z0-9._+() -]{0,180}\\.jar(\\.disabled)?", RegexOption.IGNORE_CASE))) {
            "Invalid mod filename"
        }
        val root = File(activity.filesDir, "instances/default").canonicalFile
        val directory = File(root, "mods")
        if (!directory.exists()) return JSONObject().put("changed", false).put("message", "No mods installed")
        require(directory.canonicalFile.path.startsWith(root.path + File.separator) && directory.isDirectory && !directory.isSymbolicLink()) {
            "Mods directory is unsafe"
        }
        val sourceName = if (enabled) filename.replace(Regex("(?i)\\.disabled$"), "") else if (filename.endsWith(".disabled", true)) filename else "$filename.disabled"
        val source = File(directory, sourceName)
        require(source.canonicalFile.parentFile == directory.canonicalFile && source.isFile && !source.isSymbolicLink()) {
            "Mod file was not found or is unsafe"
        }
        val target = File(directory, if (enabled) sourceName else sourceName + ".disabled")
        require(!target.exists() && source.renameTo(target)) { "Could not safely change mod state" }
        return JSONObject().put("changed", true).put("filename", target.name).put("enabled", enabled)
    }

    private fun File.isSymbolicLink(): Boolean = try {
        val canonical = canonicalFile
        canonical.path != absoluteFile.normalize().path
    } catch (_: Exception) { true }

    private fun displayName(uri: Uri): String {
        var name: String? = null
        val cursor: Cursor? = activity.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        cursor?.use { if (it.moveToFirst()) name = it.getString(0) }
        return name ?: uri.lastPathSegment?.substringAfterLast('/') ?: throw IllegalArgumentException("Selected file has no name")
    }

    private fun ensureDirectory(directory: File) {
        val base = activity.filesDir.canonicalFile.path + File.separator
        val canonical = directory.canonicalFile
        require(canonical.path.startsWith(base)) { "Android content destination escapes private app storage" }
        if (directory.exists()) require(directory.isDirectory && canonical.path == directory.absoluteFile.path) {
            "Android content destination is unsafe"
        } else require(directory.mkdirs()) { "Could not create Android content folder" }
    }
}

