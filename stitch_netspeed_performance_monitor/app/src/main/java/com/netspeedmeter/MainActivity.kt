package com.netspeedmeter

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.util.Log
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import com.netspeedmeter.engine.BackgroundScheduler
import com.netspeedmeter.engine.SettingsManager
import com.netspeedmeter.engine.WebViewBridge
import com.netspeedmeter.service.NetworkMonitorService
import com.netspeedmeter.service.OverlayService
import kotlinx.coroutines.launch
import org.json.JSONArray

class MainActivity : AppCompatActivity() {

    companion object {
        private const val TAG = "NetSpeedMeter:Main"
        private const val APP_ASSETS_HOST = "appassets.androidplatform.net"
        private const val APP_ASSETS_ROOT = "web"
        const val PREF_PENDING_OVERLAY_GRANT = "pending_overlay_grant"
    }

    private lateinit var webView: WebView
    private lateinit var webBridge: WebViewBridge
    private var filePathCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = filePathCallback ?: return@registerForActivityResult
        filePathCallback = null
        val uris = if (result.resultCode == RESULT_OK) {
            result.data?.data?.let { arrayOf(it) }
        } else {
            null
        }
        callback.onReceiveValue(uris)
    }

    private val requestPostNotificationPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted ->
        webView.evaluateJavascript(
            "window.onPermissionResult && window.onPermissionResult('notification', $isGranted)",
            null
        )
        checkPermissionStatus()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Log.d(TAG, "onCreate: START")
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webView)
        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.allowFileAccess = true
        webView.settings.allowContentAccess = true

        // Initialize bridge and register both JS interfaces before loadUrl
        webBridge = WebViewBridge(webView, lifecycleScope)
        lifecycle.addObserver(webBridge)
        webView.addJavascriptInterface(LegacyJsInterface(this), "Android")
        webView.addJavascriptInterface(webBridge, "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url ?: return super.shouldInterceptRequest(view, request)
                if (url.host == APP_ASSETS_HOST) {
                    return serveBundledWebAsset(url.path ?: "/")
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                Log.d(TAG, "onPageFinished: url=$url")

                // Start observing data now that page is ready
                webBridge.startObserving()

                // Notify web app that backend is ready
                lifecycleScope.launch {
                    webView.evaluateJavascript("window.backendReady && window.backendReady()", null)
                    // Inject initial speed data
                    val speed = NetworkMonitorService.speedLiveData.value
                    speed?.let {
                        webView.evaluateJavascript("window.onSpeedUpdate && window.onSpeedUpdate(${it.toJson()})", null)
                    }
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    val intent = fileChooserParams?.createIntent()
                        ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        // Load the bundled React PWA from local assets over virtual HTTPS origin
        Log.d(TAG, "onCreate: loading bundled web app")
        webView.loadUrl("https://$APP_ASSETS_HOST/")

        ensureCoreServicesRunning()

        // Defer: Permission onboarding handled by WebView JS bridge
        // The JS side checks first-launch and shows custom permission overlay
        // Services start only after user completes the onboarding flow
        Log.d(TAG, "onCreate: deferred — permissions handled by JS bridge")
        Log.d(TAG, "onCreate: END")
    }

    // ═══════════════════════════════════════════
    // PERMISSION BRIDGE — called from JavaScript
    // ═══════════════════════════════════════════

    /**
     * Called by JS: check which permissions are already granted.
     * Returns JSON with status of each permission.
     * JS must define: window.onPermissionStatus(json)
     */
    @SuppressLint("DefaultLocale")
    fun checkPermissionStatus() {
        val prefs = getSharedPreferences("settings", MODE_PRIVATE)
        val savedOnboardingComplete = prefs.getBoolean("onboarding_complete", false)

        val needsNotification = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
        val notificationGranted = if (needsNotification) {
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        } else true

        // If permission was revoked or an old install marked onboarding complete too early,
        // force onboarding to show again until the required notification permission is granted.
        val onboardingComplete = savedOnboardingComplete && (!needsNotification || notificationGranted)
        if (savedOnboardingComplete && !onboardingComplete) {
            prefs.edit().putBoolean("onboarding_complete", false).apply()
        }

        // This app tracks its own network usage with TrafficStats/service counters,
        // so Android's Usage Access permission is not required for the app to work.
        val usageStatsGranted = true

        val needsBattery = false
        val batteryOptimized = true

        val json = """
            {
                "onboardingComplete": $onboardingComplete,
                "notification": {"needed": $needsNotification, "granted": $notificationGranted},
                "battery": {"needed": $needsBattery, "granted": $batteryOptimized},
                "usageStats": {"needed": false, "granted": $usageStatsGranted}
            }
        """.trimIndent()

        Log.d(TAG, "checkPermissionStatus: $json")
        runOnUiThread {
            webView.evaluateJavascript("window.onPermissionStatus && window.onPermissionStatus($json)", null)
        }
    }

    /**
     * Called by JS: request notification permission (Android 13+).
     */
    fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPostNotificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            webView.evaluateJavascript(
                "window.onPermissionResult && window.onPermissionResult('notification', true)",
                null
            )
        }
    }

    /**
     * Kept for older JS builds. Usage Access is no longer required in onboarding.
     */
    fun requestUsageStatsPermission() {
        webView.evaluateJavascript(
            "window.onPermissionResult && window.onPermissionResult('usageStats', true)",
            null
        )
        checkPermissionStatus()
    }

    /**
     * Called by JS when user completes onboarding — start services.
     */
    fun completeOnboarding() {
        Log.d(TAG, "completeOnboarding: user finished permission flow")
        getSharedPreferences("settings", MODE_PRIVATE)
            .edit().putBoolean("onboarding_complete", true).apply()

        BackgroundScheduler.scheduleAll(this)

        androidx.core.content.ContextCompat.startForegroundService(
            this, Intent(this, NetworkMonitorService::class.java)
        )

        // Overlay permission will be requested separately from Settings panel,
        // not during onboarding — prevents blocking the UI with a dialog.
        if (OverlayService.isEnabled(this) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            && Settings.canDrawOverlays(this)) {
            startOverlayService()
        }

        webView.evaluateJavascript(
            "window.onOnboardingComplete && window.onOnboardingComplete()", null
        )
    }

    private fun startOverlayService() {
        startService(Intent(this, OverlayService::class.java))
    }

    override fun onResume() {
        super.onResume()
        syncOverlayPermissionState()
        ensureCoreServicesRunning()
        // Re-check after permission dialogs/settings, including stale completed onboarding.
        webView.postDelayed({ checkPermissionStatus() }, 300)
    }

    private fun syncOverlayPermissionState() {
        val prefs = getSharedPreferences("settings", MODE_PRIVATE)
        val pendingGrant = prefs.getBoolean(PREF_PENDING_OVERLAY_GRANT, false)
        val hasOverlayPerm = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)

        if (pendingGrant) {
            prefs.edit().putBoolean(PREF_PENDING_OVERLAY_GRANT, false).apply()
            if (hasOverlayPerm) {
                OverlayService.setEnabled(this, true)
                SettingsManager.setOverlayEnabledPref(this, true)
                startOverlayService()
            } else {
                OverlayService.setEnabled(this, false)
                SettingsManager.setOverlayEnabledPref(this, false)
            }
        } else if (!hasOverlayPerm && (OverlayService.isEnabled(this) || SettingsManager.isOverlayEnabled(this))) {
            OverlayService.setEnabled(this, false)
            SettingsManager.setOverlayEnabledPref(this, false)
        }

        val currentEnabled = SettingsManager.isOverlayEnabled(this) && hasOverlayPerm
        webView.post {
            webView.evaluateJavascript(
                "window.onOverlayStateChanged && window.onOverlayStateChanged($currentEnabled)",
                null
            )
        }
    }

    private fun ensureCoreServicesRunning() {
        val prefs = getSharedPreferences("settings", MODE_PRIVATE)
        val onboardingComplete = prefs.getBoolean("onboarding_complete", false)
        if (!onboardingComplete || !SettingsManager.isServiceEnabled(this)) return

        BackgroundScheduler.scheduleAll(this)
        ContextCompat.startForegroundService(this, Intent(this, NetworkMonitorService::class.java))

        if (OverlayService.isEnabled(this) && (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this))) {
            startOverlayService()
        }
    }

    private fun serveBundledWebAsset(rawPath: String): WebResourceResponse? {
        var cleanPath = rawPath.trimStart('/')
        if (cleanPath.isEmpty()) {
            cleanPath = "index.html"
        }
        if (cleanPath == "sw.js" || cleanPath == "registerSW.js") {
            return WebResourceResponse(
                "application/javascript",
                "utf-8",
                "/* ServiceWorker disabled in native Android WebView */\n".byteInputStream()
            )
        }
        if (cleanPath.contains("..")) return null

        val candidate = "$APP_ASSETS_ROOT/$cleanPath"
        val stream = try {
            assets.open(candidate)
        } catch (_: Exception) {
            if (!cleanPath.contains('.')) {
                try {
                    cleanPath = "index.html"
                    assets.open("$APP_ASSETS_ROOT/index.html")
                } catch (_: Exception) {
                    null
                }
            } else {
                null
            }
        } ?: return null

        val mimeType = when (cleanPath.substringAfterLast('.', "").lowercase()) {
            "html" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json", "webmanifest" -> "application/json"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "svg" -> "image/svg+xml"
            "ico" -> "image/x-icon"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            else -> "application/octet-stream"
        }
        val encoding = if (mimeType.startsWith("text/") || mimeType == "application/javascript" || mimeType == "application/json" || mimeType == "image/svg+xml") "utf-8" else null
        return WebResourceResponse(mimeType, encoding, stream)
    }

    override fun onDestroy() {
        super.onDestroy()
        // Cleanup is handled by lifecycle observer
    }

    /**
     * Legacy JavaScript interface for compatibility with existing frontend.
     * Delegates to WebViewBridge.
     */
    private class LegacyJsInterface(private val activity: MainActivity) {
        @android.webkit.JavascriptInterface
        fun startSpeedTest() {
            activity.lifecycleScope.launch {
                activity.webBridge.startSpeedTest()
            }
        }

        @android.webkit.JavascriptInterface
        fun getCurrentSpeed(): String {
            return activity.webBridge.getCurrentSpeed()
        }

        @android.webkit.JavascriptInterface
        fun toggleOverlay(enable: Boolean) {
            activity.webBridge.toggleOverlay(enable)
        }

        @android.webkit.JavascriptInterface
        fun toggleService(enable: Boolean) {
            activity.webBridge.toggleService(enable)
        }

        @android.webkit.JavascriptInterface
        fun getDataUsage(): String {
            return activity.webBridge.getDataUsage()
        }

        @android.webkit.JavascriptInterface
        fun getHistory(): String {
            return activity.webBridge.getHistory()
        }

        @android.webkit.JavascriptInterface
        fun getDataUsageHistory(days: Int) {
            activity.webBridge.getDataUsageHistory(days)
        }

        @android.webkit.JavascriptInterface
        fun deleteSpeedEntry(entryId: String) {
            val idLong = entryId.toLongOrNull() ?: return
            val payload = JSONArray().put(idLong).toString()
            activity.lifecycleScope.launch {
                activity.webBridge.deleteHistory(payload)
            }
        }

        @android.webkit.JavascriptInterface
        fun deleteHistory(timestampsJson: String) {
            activity.lifecycleScope.launch {
                activity.webBridge.deleteHistory(timestampsJson)
            }
        }

        @android.webkit.JavascriptInterface
        fun deleteDataUsageHistory(datesJson: String) {
            activity.lifecycleScope.launch {
                activity.webBridge.deleteDataUsageHistory(datesJson)
            }
        }

        @android.webkit.JavascriptInterface
        fun saveSettings(key: String, value: String) {
            activity.webBridge.saveSettings(key, value)
        }

        @android.webkit.JavascriptInterface
        fun loadSettings(key: String): String {
            return activity.webBridge.loadSettings(key)
        }

        // ── Permission Onboarding Bridge ──

        @android.webkit.JavascriptInterface
        fun checkPermissionStatus() {
            activity.checkPermissionStatus()
        }

        @android.webkit.JavascriptInterface
        fun requestNotificationPermission() {
            activity.requestNotificationPermission()
        }

        @android.webkit.JavascriptInterface
        fun requestUsageStatsPermission() {
            activity.requestUsageStatsPermission()
        }

        @android.webkit.JavascriptInterface
        fun completeOnboarding() {
            activity.completeOnboarding()
        }
    }
}