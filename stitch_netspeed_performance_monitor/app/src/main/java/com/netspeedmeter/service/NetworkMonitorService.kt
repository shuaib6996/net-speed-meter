package com.netspeedmeter.service

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.SharedPreferences
import android.content.pm.ServiceInfo
import android.net.TrafficStats
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.MutableLiveData
import com.netspeedmeter.MainActivity
import com.netspeedmeter.R
import com.netspeedmeter.engine.DataUsageTracker
import com.netspeedmeter.engine.SettingsManager
import com.netspeedmeter.receiver.BootReceiver
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Foreground service that continuously monitors network speed using TrafficStats.
 * Runs a loop every second, calculates download/upload speeds, and updates LiveData.
 */
class NetworkMonitorService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var monitoringJob: Job? = null
    private val dbSaveMutex = Mutex()

    private var previousRxBytes = 0L
    private var previousTxBytes = 0L
    private var previousTime = 0L

    private val speedBuffer = ArrayDeque<SpeedData>(BUFFER_SIZE)

    // Performance optimization variables
    private var lowPowerMode = false
    @Volatile
    private var screenOffMode = false
    @Volatile
    private var dataSaverEnabled = false
    @Volatile
    private var unitPreference = "kbps"
    private var adaptiveInterval = 1000L // Start with 1 second
    private var consecutiveLowActivity = 0
    private var consecutiveRealUploadSamples = 0
    @Volatile
    private var lastMeasuredPingMs = 0
    private var lastPingAttemptAtMs = 0L
    private var currentUsageDate = ""
    private var cachedDbUsageDate = ""
    private var cachedDbTotalMb = 0.0
    private var lastDbSnapshotAtMs = 0L

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> screenOffMode = true
                Intent.ACTION_SCREEN_ON -> screenOffMode = false
            }
        }
    }

    private val prefListener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
        if (key == "unit_preference" || key == "data_saver") {
            reloadPreferences()
        }
    }

    companion object {
        const val NOTIFICATION_CHANNEL_ID = "network_monitor_channel"
        const val NOTIFICATION_ID = 101
        const val BUFFER_SIZE = 5
        private const val TAG = "NetSpeedMeter:Service"
        private const val PING_INTERVAL_MS = 10_000L
        private const val PING_TIMEOUT_MS = 1_500

        // LiveData for UI observation
        val speedLiveData = MutableLiveData<SpeedData>()

        // Accumulated usage for the current session (since service started)
        @Volatile @JvmStatic var sessionMobileBytes = 0L
        @Volatile @JvmStatic var sessionWifiBytes = 0L

        // Last saved to DB
        @Volatile @JvmStatic var lastSavedMobileBytes = 0L
        @Volatile @JvmStatic var lastSavedWifiBytes = 0L
    }

    override fun onCreate() {
        super.onCreate()
        Log.d(TAG, "onCreate: service starting")
        createNotificationChannel()

        reloadPreferences()
        getSharedPreferences("settings", Context.MODE_PRIVATE)
            .registerOnSharedPreferenceChangeListener(prefListener)

        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        screenOffMode = powerManager?.let { !it.isInteractive } ?: false
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_OFF)
            addAction(Intent.ACTION_SCREEN_ON)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenReceiver, filter, RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(screenReceiver, filter)
        }

        Log.d(TAG, "onCreate: calling startForeground")
        val initialNotification = createNotification("NetSpeed Meter", "Starting monitor...", 0.0)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                initialNotification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(NOTIFICATION_ID, initialNotification)
        }

        ensureOverlayRunningIfEnabled()

        Log.d(TAG, "onCreate: startForeground done, starting monitoring")
        startMonitoring()
        Log.d(TAG, "onCreate: service started successfully")
    }

    private fun reloadPreferences() {
        unitPreference = SettingsManager.getUnitPreference(this)
        dataSaverEnabled = SettingsManager.isDataSaverEnabled(this)
    }

    private fun ensureOverlayRunningIfEnabled() {
        if (!OverlayService.isEnabled(this)) return
        val hasOverlayPermission = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)
        if (!hasOverlayPermission) return
        try {
            startService(Intent(this, OverlayService::class.java))
        } catch (e: IllegalStateException) {
            Log.w(TAG, "OverlayService could not start from background state", e)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        reloadPreferences()
        ensureOverlayRunningIfEnabled()
        if (monitoringJob?.isActive != true) {
            startMonitoring()
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startMonitoring() {
        monitoringJob?.cancel()
        monitoringJob = serviceScope.launch {
            previousRxBytes = TrafficStats.getTotalRxBytes().coerceAtLeast(0L)
            previousTxBytes = TrafficStats.getTotalTxBytes().coerceAtLeast(0L)
            previousTime = SystemClock.elapsedRealtime()
            currentUsageDate = DataUsageTracker.todayKey()

            while (isActive) {
                val interval = calculateAdaptiveInterval()
                delay(interval)

                val todayKey = DataUsageTracker.todayKey()
                if (todayKey != currentUsageDate) {
                    flushPendingUsage()
                    sessionMobileBytes = 0L
                    sessionWifiBytes = 0L
                    lastSavedMobileBytes = 0L
                    lastSavedWifiBytes = 0L
                    currentUsageDate = todayKey
                    cachedDbUsageDate = ""
                    cachedDbTotalMb = 0.0
                }

                val rawRxBytes = TrafficStats.getTotalRxBytes()
                val rawTxBytes = TrafficStats.getTotalTxBytes()
                val currentRxBytes = if (rawRxBytes == TrafficStats.UNSUPPORTED.toLong() || rawRxBytes < 0L) previousRxBytes else rawRxBytes
                val currentTxBytes = if (rawTxBytes == TrafficStats.UNSUPPORTED.toLong() || rawTxBytes < 0L) previousTxBytes else rawTxBytes
                val currentTime = SystemClock.elapsedRealtime()

                val timeDelta = (currentTime - previousTime).coerceAtLeast(1L)
                val downloadBytesDelta = (currentRxBytes - previousRxBytes).coerceAtLeast(0L)
                val uploadBytesDelta = (currentTxBytes - previousTxBytes).coerceAtLeast(0L)

                val downloadBps = downloadBytesDelta * 1000.0 / timeDelta
                val uploadBps = uploadBytesDelta * 1000.0 / timeDelta

                val downloadKbps = downloadBps / 1024.0
                val uploadKbps = uploadBps / 1024.0
                val displayUploadKbps = filterAckOnlyUpload(downloadKbps, uploadKbps)

                maybeRefreshPing()
                val ping = lastMeasuredPingMs

                val finalUnit: String
                val displayDownload: Double
                val displayUpload: Double

                when (unitPreference.lowercase(Locale.US)) {
                    "mbps" -> {
                        finalUnit = "Mbps"
                        displayDownload = downloadKbps / 1024.0
                        displayUpload = displayUploadKbps / 1024.0
                    }
                    "mb/s" -> {
                        finalUnit = "MB/s"
                        displayDownload = downloadKbps / 1024.0 / 8.0
                        displayUpload = displayUploadKbps / 1024.0 / 8.0
                    }
                    else -> { // Default to kbps
                        finalUnit = "kbps"
                        displayDownload = downloadKbps
                        displayUpload = displayUploadKbps
                    }
                }

                // Track usage
                val totalBytesDelta = downloadBytesDelta + uploadBytesDelta
                val isMobile = DataUsageTracker.isOnMobileData(this@NetworkMonitorService)
                if (isMobile) {
                    sessionMobileBytes += totalBytesDelta
                } else {
                    sessionWifiBytes += totalBytesDelta
                }

                // Periodically save to DB safely without dropping bytes arrived mid-write
                val uncommittedMobile = (sessionMobileBytes - lastSavedMobileBytes).coerceAtLeast(0L)
                val uncommittedWifi = (sessionWifiBytes - lastSavedWifiBytes).coerceAtLeast(0L)
                if (uncommittedMobile + uncommittedWifi >= 500 * 1024) {
                    flushPendingUsage()
                }

                val speedData = SpeedData(
                    downloadSpeed = displayDownload,
                    uploadSpeed = displayUpload,
                    ping = ping,
                    unit = finalUnit
                )

                speedBuffer.addLast(speedData)
                if (speedBuffer.size > BUFFER_SIZE) {
                    speedBuffer.removeFirst()
                }
                val averaged = averageSpeedData()

                updateAdaptiveInterval(downloadBytesDelta, uploadBytesDelta)
                speedLiveData.postValue(averaged)

                // Update Notification with live speed and today's usage
                updateNotification(averaged)

                previousRxBytes = currentRxBytes
                previousTxBytes = currentTxBytes
                previousTime = currentTime
            }
        }
    }

    private suspend fun flushPendingUsage() {
        dbSaveMutex.withLock {
            val deltaMobile = (sessionMobileBytes - lastSavedMobileBytes).coerceAtLeast(0L)
            val deltaWifi = (sessionWifiBytes - lastSavedWifiBytes).coerceAtLeast(0L)
            if (deltaMobile == 0L && deltaWifi == 0L) return@withLock

            DataUsageTracker.incrementUsage(this@NetworkMonitorService, deltaMobile, deltaWifi)
            lastSavedMobileBytes += deltaMobile
            lastSavedWifiBytes += deltaWifi
            lastDbSnapshotAtMs = 0L // refresh cached snapshot
        }
    }

    private fun maybeRefreshPing() {
        if (screenOffMode || dataSaverEnabled) return
        val now = SystemClock.elapsedRealtime()
        if (now - lastPingAttemptAtMs < PING_INTERVAL_MS) return
        lastPingAttemptAtMs = now

        serviceScope.launch(Dispatchers.IO) {
            lastMeasuredPingMs = measureLightweightPingMs()
        }
    }

    private fun measureLightweightPingMs(): Int {
        return try {
            val start = System.nanoTime()
            Socket().use { socket ->
                socket.connect(InetSocketAddress("1.1.1.1", 443), PING_TIMEOUT_MS)
            }
            ((System.nanoTime() - start) / 1_000_000L).toInt().coerceAtLeast(1)
        } catch (_: Exception) {
            0
        }
    }

    private suspend fun updateNotification(speed: SpeedData) {
        val downloadKbps = speedToKbps(speed.downloadSpeed, speed.unit)
        val uploadKbps = speedToKbps(speed.uploadSpeed, speed.unit)
        val totalKbps = downloadKbps + uploadKbps

        val (downVal, downUnit) = formatSpeedForDisplay(downloadKbps)
        val (upVal, upUnit) = formatSpeedForDisplay(uploadKbps)

        val downloadStr = "$downVal$downUnit"
        val uploadStr = "$upVal$upUnit"

        try {
            val now = SystemClock.elapsedRealtime()
            val today = DataUsageTracker.todayKey()
            if (cachedDbUsageDate != today || now - lastDbSnapshotAtMs >= 15_000L) {
                val usage = withContext(Dispatchers.IO) {
                    DataUsageTracker.getTodayUsage(this@NetworkMonitorService)
                }
                cachedDbTotalMb = usage.mobileData + usage.wifiData
                cachedDbUsageDate = today
                lastDbSnapshotAtMs = now
            }

            val uncommittedMobileMB = (sessionMobileBytes - lastSavedMobileBytes).coerceAtLeast(0L) / (1024.0 * 1024.0)
            val uncommittedWifiMB = (sessionWifiBytes - lastSavedWifiBytes).coerceAtLeast(0L) / (1024.0 * 1024.0)
            val currentTotalMB = cachedDbTotalMb + uncommittedMobileMB + uncommittedWifiMB

            val dataUsageStr = formatDataUsage(currentTotalMB)
            val contentTitle = "DL: $downloadStr  |  UL: $uploadStr"
            val contentText = if (dataUsageStr.isNotEmpty()) "Today: $dataUsageStr" else "Monitoring..."

            val notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            notificationManager.notify(NOTIFICATION_ID, createNotification(contentTitle, contentText, totalKbps))
        } catch (e: Exception) {
            Log.w(TAG, "Failed to update notification", e)
        }
    }

    /**
     * Convert speed value from its native unit to kbps for consistent scaling.
     */
    private fun speedToKbps(value: Double, unit: String): Double {
        return when (unit.lowercase()) {
            "mbps" -> value * 1024.0
            "mb/s" -> value * 8192.0
            else -> value
        }
    }

    /**
     * Format speed for notification display: auto-scale b → kb → mb.
     */
    private fun formatSpeedForDisplay(kbps: Double): Pair<String, String> {
        return when {
            kbps < 1.0 -> String.format("%.0f", kbps * 1024.0) to "B"
            kbps < 1000.0 -> String.format("%.0f", kbps) to "KB"
            else -> String.format("%.1f", kbps / 1024.0) to "MB"
        }
    }

    /**
     * Format data usage in human-readable form.
     */
    private fun formatDataUsage(mb: Double): String {
        return when {
            mb >= 1024.0 -> String.format("%.1f GB", mb / 1024.0)
            mb >= 1.0 -> String.format("%.0f MB", mb)
            else -> String.format("%.1f MB", mb)
        }
    }

    private fun filterAckOnlyUpload(downloadKbps: Double, uploadKbps: Double): Double {
        // TrafficStats TX includes TCP ACK/control packets during downloads. Hide those
        // one-sided upload blips unless upload is strong enough for consecutive samples.
        if (uploadKbps < 32.0) {
            consecutiveRealUploadSamples = 0
            return 0.0
        }

        if (downloadKbps > 64.0) {
            val realUploadThreshold = max(128.0, downloadKbps * 0.25)
            val looksLikeRealUpload = uploadKbps >= realUploadThreshold
            consecutiveRealUploadSamples = if (looksLikeRealUpload) consecutiveRealUploadSamples + 1 else 0
            return if (consecutiveRealUploadSamples >= 2) uploadKbps else 0.0
        }

        consecutiveRealUploadSamples = 0
        return uploadKbps
    }

    private fun averageSpeedData(): SpeedData {
        if (speedBuffer.isEmpty()) return SpeedData()
        val latest = speedBuffer.last()
        val avgDownload = speedBuffer.map { it.downloadSpeed }.average()
        val avgUpload = if (latest.uploadSpeed <= 0.0) 0.0 else speedBuffer.map { it.uploadSpeed }.average()
        val avgPing = speedBuffer.map { it.ping }.average().roundToInt()
        return SpeedData(
            downloadSpeed = avgDownload,
            uploadSpeed = avgUpload,
            ping = avgPing,
            unit = latest.unit
        )
    }

    private fun createNotification(contentTitle: String, contentText: String, totalKbps: Double): Notification {
        val pendingIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE
        )

        // Create a bitmap for the small icon to show the actual speed with unit
        val (speedVal, speedUnit) = formatSpeedForDisplay(totalKbps)
        val bitmap = createSpeedBitmap(speedVal, speedUnit)
        val icon = IconCompat.createWithBitmap(bitmap)

        return NotificationCompat.Builder(this, NOTIFICATION_CHANNEL_ID)
            .setSmallIcon(icon)
            .setContentTitle(contentTitle)
            .setContentText(contentText)
            .setOngoing(true)
            .setShowWhen(false)
            .setSilent(true)
            .setSortKey("0")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(pendingIntent)
            .build()
    }

    private fun createSpeedBitmap(value: String, unit: String): android.graphics.Bitmap {
        val bitmap = android.graphics.Bitmap.createBitmap(96, 96, android.graphics.Bitmap.Config.ARGB_8888)
        val canvas = android.graphics.Canvas(bitmap)

        val valuePaint = android.graphics.Paint().apply {
            color = android.graphics.Color.WHITE
            textSize = 58f 
            typeface = android.graphics.Typeface.create("sans-serif-condensed", android.graphics.Typeface.BOLD)
            textAlign = android.graphics.Paint.Align.CENTER
            isAntiAlias = true
        }

        // Auto-scale value text if it's too wide
        val maxWidth = 90f
        var valSize = 58f
        valuePaint.textSize = valSize
        while (valuePaint.measureText(value) > maxWidth && valSize > 30f) {
            valSize -= 2f
            valuePaint.textSize = valSize
        }

        val unitPaint = android.graphics.Paint().apply {
            color = android.graphics.Color.WHITE
            textSize = 34f
            typeface = android.graphics.Typeface.create("sans-serif-condensed", android.graphics.Typeface.BOLD)
            textAlign = android.graphics.Paint.Align.CENTER
            isAntiAlias = true
        }

        // Auto-scale unit text
        var unitSize = 34f
        unitPaint.textSize = unitSize
        while (unitPaint.measureText(unit) > maxWidth && unitSize > 20f) {
            unitSize -= 2f
            unitPaint.textSize = unitSize
        }

        // Draw value (centered horizontally, upper half)
        val valueY = if (valSize > 50f) 52f else 48f
        canvas.drawText(value, 48f, valueY, valuePaint)

        // Draw unit (centered horizontally, lower half)
        canvas.drawText(unit, 48f, 88f, unitPaint)

        return bitmap
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        scheduleSelfRestart()
        super.onTaskRemoved(rootIntent)
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                NOTIFICATION_CHANNEL_ID,
                "Network Monitor",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Monitors network speed in real-time"
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: IllegalArgumentException) {
        }
        getSharedPreferences("settings", Context.MODE_PRIVATE)
            .unregisterOnSharedPreferenceChangeListener(prefListener)
        monitoringJob?.cancel()
        serviceScope.cancel()
        scheduleSelfRestart()
        super.onDestroy()
    }

    private fun scheduleSelfRestart() {
        if (!SettingsManager.isServiceEnabled(this)) return

        val restartIntent = Intent(this, BootReceiver::class.java).apply {
            action = BootReceiver.ACTION_RESTART_MONITOR
        }
        val pendingIntent = PendingIntent.getBroadcast(
            this,
            1001,
            restartIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val alarmManager = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val triggerAt = SystemClock.elapsedRealtime() + 5_000L
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            alarmManager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pendingIntent)
        } else {
            alarmManager.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pendingIntent)
        }
    }
    
    /**
     * Calculate adaptive interval based on power state and network activity.
     * Returns interval in milliseconds.
     */
    private fun calculateAdaptiveInterval(): Long {
        // Check power manager for battery saver mode
        val powerManager = getSystemService(Context.POWER_SERVICE) as? PowerManager
        lowPowerMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            powerManager?.isPowerSaveMode ?: false
        } else {
            false
        }
        
        // Base interval
        var interval = adaptiveInterval
        
        // Adjust based on power state and data saver preference
        if (dataSaverEnabled || lowPowerMode) {
            interval = max(interval, 5000L) // At least 5 seconds in data saver / battery saver
        } else if (screenOffMode) {
            interval = max(interval, 3000L) // At least 3 seconds when screen is off
        }
        
        // Ensure interval is within bounds (500ms to 10 seconds)
        return interval.coerceIn(500L, 10000L)
    }
    
    /**
     * Update adaptive interval based on network activity.
     * If network is idle for consecutive cycles, increase interval to save battery.
     */
    private fun updateAdaptiveInterval(downloadBytesDelta: Long, uploadBytesDelta: Long) {
        val totalBytesDelta = downloadBytesDelta + uploadBytesDelta
        val isNetworkActive = totalBytesDelta > 1024 // More than 1KB transferred
        
        if (isNetworkActive) {
            consecutiveLowActivity = 0
            // Reset to faster interval when network is active
            adaptiveInterval = 1000L
        } else {
            consecutiveLowActivity++
            // Gradually increase interval when network is idle
            when {
                consecutiveLowActivity > 30 -> adaptiveInterval = 10000L // 10 seconds after 30 idle cycles
                consecutiveLowActivity > 20 -> adaptiveInterval = 5000L  // 5 seconds after 20 idle cycles
                consecutiveLowActivity > 10 -> adaptiveInterval = 3000L  // 3 seconds after 10 idle cycles
                consecutiveLowActivity > 5 -> adaptiveInterval = 2000L   // 2 seconds after 5 idle cycles
            }
        }
    }
}

/**
 * Data class representing current speed metrics.
 */
data class SpeedData(
    val downloadSpeed: Double = 0.0,
    val uploadSpeed: Double = 0.0,
    val ping: Int = 0,
    val unit: String = "KBPS"
) {
    fun toJson(): String {
        return org.json.JSONObject().apply {
            put("downloadSpeed", downloadSpeed)
            put("uploadSpeed", uploadSpeed)
            put("ping", ping)
            put("unit", unit)
        }.toString()
    }
}