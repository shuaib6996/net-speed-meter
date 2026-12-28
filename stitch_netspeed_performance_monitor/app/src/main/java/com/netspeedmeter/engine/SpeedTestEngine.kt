package com.netspeedmeter.engine

import android.content.Context
import android.os.SystemClock
import android.util.Log
import com.netspeedmeter.database.AppDatabase
import com.netspeedmeter.database.entity.SpeedTestHistoryEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okio.BufferedSink
import org.json.JSONObject
import java.io.IOException
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Collections
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Engine for performing real speed tests (download, upload, ping, jitter, packet loss).
 * Uses actual HTTP downloads and measures bytes transferred directly rather than
 * relying on TrafficStats (which counts ALL device traffic and inflates results).
 *
 * Test stages: ping → download → upload → complete
 */
object SpeedTestEngine {

    private const val TAG = "SpeedTestEngine"

    // ── Server endpoints ──
    data class SpeedTestServer(
        val id: String,
        val name: String,
        val location: String,
        val downloadUrl: String,
        val uploadUrl: String,
        val pingHost: String,
        val pingCount: Int = 10,
        val uploadBytes: Int = 8_000_000
    )

    val availableServers = listOf(
        SpeedTestServer("cloudflare", "Standard", "Cloudflare Edge",
            "https://speed.cloudflare.com/__down?bytes=25000000",
            "https://speed.cloudflare.com/__up",
            "1.1.1.1",
            pingCount = 10,
            uploadBytes = 8_000_000),
        SpeedTestServer("quick", "Quick", "Cloudflare Edge",
            "https://speed.cloudflare.com/__down?bytes=5000000",
            "https://speed.cloudflare.com/__up",
            "1.1.1.1",
            pingCount = 6,
            uploadBytes = 2_000_000),
        SpeedTestServer("throughput", "Deep Test", "Cloudflare Edge",
            "https://speed.cloudflare.com/__down?bytes=25000000",
            "https://speed.cloudflare.com/__up",
            "1.0.0.1",
            pingCount = 14,
            uploadBytes = 8_000_000),
        SpeedTestServer("latency", "Latency Focus", "Cloudflare Edge",
            "https://speed.cloudflare.com/__down?bytes=5000000",
            "https://speed.cloudflare.com/__up",
            "8.8.8.8",
            pingCount = 20,
            uploadBytes = 2_000_000)
    )

    private var selectedServer: SpeedTestServer = availableServers[0]

    private val cancelled = AtomicBoolean(false)
    private val activeCalls: MutableList<Call> = Collections.synchronizedList(mutableListOf())

    private val httpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .writeTimeout(20, TimeUnit.SECONDS)
            .build()
    }

    private const val PARALLEL_CONNECTIONS = 2
    private const val PING_COUNT = 10
    private const val PING_TIMEOUT_MS = 2000
    private const val DOWNLOAD_WARMUP_MS = 1000L
    private const val MAX_STAGE_DURATION_MS = 10_000L
    private const val SAMPLE_INTERVAL_MS = 500L
    private const val UPLOAD_SIZE_BYTES = 8_000_000

    data class SpeedTestProgress(
        val stage: String,
        val progress: Float,
        val currentSpeed: Double = 0.0,
        val pingMs: Int = 0
    ) {
        fun toJson(): String {
            return JSONObject().apply {
                put("stage", stage)
                put("progress", progress.toDouble())
                put("currentSpeed", currentSpeed)
                put("pingMs", pingMs)
            }.toString()
        }
    }

    data class SpeedTestResult(
        val downloadResult: Double,
        val uploadResult: Double,
        val pingScore: Int,
        val jitter: Double,
        val packetLoss: Double,
        val stabilityIndex: Double,
        val ispName: String = "",
        val connectionType: String = "",
        val serverLocation: String = "",
        val error: String? = null
    ) {
        fun toJson(): String {
            return JSONObject().apply {
                put("downloadResult", downloadResult)
                put("uploadResult", uploadResult)
                put("pingScore", pingScore)
                put("jitter", jitter)
                put("packetLoss", packetLoss)
                put("stabilityIndex", stabilityIndex)
                put("ispName", ispName)
                put("connectionType", connectionType)
                put("serverLocation", serverLocation)
                if (error != null) put("error", error)
            }.toString()
        }
    }

    fun selectServer(serverId: String): Boolean {
        val server = availableServers.find { it.id == serverId }
        if (server != null) {
            selectedServer = server
            return true
        }
        return false
    }

    fun getSelectedServer(): SpeedTestServer = selectedServer

    fun cancel() {
        cancelled.set(true)
        cancelActiveCalls()
    }

    private fun cancelActiveCalls() {
        synchronized(activeCalls) {
            activeCalls.forEach { it.cancel() }
            activeCalls.clear()
        }
    }

    /**
     * Start a full speed test: Ping → Download → Upload.
     * Uses actual byte counting from HTTP responses (not TrafficStats).
     */
    suspend fun startTest(
        context: Context,
        onProgress: (SpeedTestProgress) -> Unit = {},
        onComplete: (SpeedTestResult) -> Unit
    ) = withContext(Dispatchers.IO) {
        cancelled.set(false)
        val server = selectedServer

        try {
            val networkInfo = NetworkInfoProvider.fetch(context)

            // Stage 1: Ping & Jitter
            if (cancelled.get()) return@withContext
            onProgress(SpeedTestProgress("ping", 0.0f))
            val pingResult = measurePingAndJitter(server.pingHost, server.pingCount) { pingMs, progress ->
                onProgress(SpeedTestProgress("ping", progress, pingMs = pingMs))
            }
            if (cancelled.get()) return@withContext
            onProgress(SpeedTestProgress("ping", 1.0f, pingMs = pingResult.first))

            // Stage 2: Download (parallel connections, real byte counting)
            if (cancelled.get()) return@withContext
            onProgress(SpeedTestProgress("download", 0.0f))
            val downloadSpeed = measureDownloadSpeed(server.downloadUrl) { speed, progress ->
                onProgress(SpeedTestProgress("download", progress, currentSpeed = speed))
            }
            if (cancelled.get()) return@withContext
            onProgress(SpeedTestProgress("download", 1.0f, currentSpeed = downloadSpeed))
            Log.d(TAG, "Download result: $downloadSpeed Mbps")

            // Stage 3: Upload (real byte counting)
            if (cancelled.get()) return@withContext
            onProgress(SpeedTestProgress("upload", 0.0f))
            val uploadSpeed = measureUploadSpeed(server.uploadUrl, server.uploadBytes) { speed, progress ->
                onProgress(SpeedTestProgress("upload", progress, currentSpeed = speed))
            }
            if (cancelled.get()) return@withContext
            onProgress(SpeedTestProgress("upload", 1.0f, currentSpeed = uploadSpeed))
            Log.d(TAG, "Upload result: $uploadSpeed Mbps")

            val stability = calculateStability(
                pingResult.first, pingResult.second, pingResult.third,
                downloadSpeed, uploadSpeed
            )

            val result = SpeedTestResult(
                downloadResult = downloadSpeed,
                uploadResult = uploadSpeed,
                pingScore = pingResult.first,
                jitter = pingResult.second,
                packetLoss = pingResult.third,
                stabilityIndex = stability,
                ispName = networkInfo.ispName,
                connectionType = networkInfo.connectionType,
                serverLocation = "${server.name} (${server.location})"
            )

            // Save to database
            val history = SpeedTestHistoryEntity(
                downloadResult = downloadSpeed,
                uploadResult = uploadSpeed,
                pingScore = pingResult.first,
                jitter = pingResult.second,
                packetLoss = pingResult.third,
                stabilityIndex = stability,
                ispName = networkInfo.ispName,
                connectionType = networkInfo.connectionType,
                serverLocation = "${server.name} (${server.location})"
            )
            AppDatabase.getInstance(context).appDao().insertSpeedTestHistory(history)

            onProgress(SpeedTestProgress("complete", 1.0f))
            onComplete(result)

        } catch (e: Exception) {
            if (cancelled.get()) return@withContext
            Log.e(TAG, "Speed test failed", e)
            // Return error result instead of fake data
            val errorResult = SpeedTestResult(
                downloadResult = 0.0,
                uploadResult = 0.0,
                pingScore = 0,
                jitter = 0.0,
                packetLoss = 100.0,
                stabilityIndex = 0.0,
                error = "Test failed: ${e.message ?: "Network error"}"
            )
            onComplete(errorResult)
        }
    }

    /**
     * Measure ping, jitter, and packet loss using TCP socket connections.
     * Failed attempts count toward packet loss without polluting ping/jitter stats.
     */
    private suspend fun measurePingAndJitter(
        host: String = "8.8.8.8",
        pingCount: Int = PING_COUNT,
        onProgress: (pingMs: Int, progress: Float) -> Unit
    ): Triple<Int, Double, Double> {
        val count = pingCount.coerceAtLeast(1)
        val successfulPings = mutableListOf<Long>()
        var failed = 0
        var lastDisplayedPing = 0

        for (i in 0 until count) {
            if (cancelled.get()) break
            try {
                val start = System.nanoTime()
                Socket().use { socket ->
                    socket.connect(InetSocketAddress(host, 53), PING_TIMEOUT_MS)
                }
                val duration = ((System.nanoTime() - start) / 1_000_000L).coerceAtLeast(1L)
                successfulPings.add(duration)
                lastDisplayedPing = duration.toInt()
            } catch (_: IOException) {
                failed++
            }
            onProgress(lastDisplayedPing, (i + 1).toFloat() / count)
            if (i < count - 1 && !cancelled.get()) {
                delay(50L)
            }
        }

        if (successfulPings.isEmpty() && !cancelled.get()) {
            throw IOException("Network unreachable: ping attempts failed")
        }

        val average = if (successfulPings.isNotEmpty()) successfulPings.average().roundToInt() else 0
        val jitter = calculateJitter(successfulPings)
        val packetLoss = roundToTwoDecimals((failed.toDouble() / count) * 100.0)

        return Triple(average, jitter, packetLoss)
    }

    private fun calculateJitter(pings: List<Long>): Double {
        if (pings.size < 2) return 0.0
        val mean = pings.average()
        val variance = pings.map { (it - mean) * (it - mean) }.average()
        return roundToTwoDecimals(sqrt(variance))
    }

    /**
     * Measure download speed by counting actual bytes received from HTTP response.
     * Uses parallel connections for accuracy. Does NOT use TrafficStats.
     */
    private suspend fun measureDownloadSpeed(
        url: String,
        onProgress: (speedMbps: Double, progress: Float) -> Unit
    ): Double = coroutineScope {
        val totalBytesDownloaded = AtomicLong(0)
        val testStartTime = SystemClock.elapsedRealtime()
        val speedSamples = Collections.synchronizedList(mutableListOf<Double>())
        val stageTimedOut = AtomicBoolean(false)

        val jobs = (1..PARALLEL_CONNECTIONS).map {
            async(Dispatchers.IO) {
                downloadAndCount(url, totalBytesDownloaded, stageTimedOut)
            }
        }

        val monitorJob = async(Dispatchers.IO) {
            var lastReportTime = testStartTime
            var lastReportBytes = 0L

            while (!cancelled.get() && !stageTimedOut.get()) {
                delay(SAMPLE_INTERVAL_MS)
                val now = SystemClock.elapsedRealtime()
                val elapsed = now - testStartTime
                val currentTotalBytes = totalBytesDownloaded.get()
                val intervalMs = now - lastReportTime
                val intervalBytes = currentTotalBytes - lastReportBytes

                if (intervalMs > 0 && elapsed >= DOWNLOAD_WARMUP_MS) {
                    val speedMbps = bytesPerIntervalToMbps(intervalBytes, intervalMs)
                    if (speedMbps > 0.0) speedSamples.add(speedMbps)
                    val progress = (elapsed.toFloat() / MAX_STAGE_DURATION_MS).coerceIn(0.05f, 0.95f)
                    onProgress(roundToTwoDecimals(speedMbps), progress)
                }

                lastReportTime = now
                lastReportBytes = currentTotalBytes

                if (elapsed >= MAX_STAGE_DURATION_MS) {
                    stageTimedOut.set(true)
                    cancelActiveCalls()
                    break
                }
                if (jobs.all { it.isCompleted }) break
            }
        }

        try {
            jobs.awaitAll()
        } catch (_: Exception) { }
        monitorJob.cancel()

        val testEndTime = SystemClock.elapsedRealtime()
        val totalBytes = totalBytesDownloaded.get()
        if (totalBytes <= 0L && !cancelled.get()) {
            throw IOException("Download failed: no data received")
        }
        val totalTimeMs = (testEndTime - testStartTime).coerceAtLeast(1)

        val measuredSpeed = if (speedSamples.isNotEmpty()) {
            speedSamples.average()
        } else {
            bytesPerIntervalToMbps(totalBytes, totalTimeMs)
        }

        Log.d(TAG, "Download: ${totalBytes} bytes in ${totalTimeMs}ms = ${roundToTwoDecimals(measuredSpeed)} Mbps")
        roundToTwoDecimals(measuredSpeed.coerceAtLeast(0.0))
    }

    /**
     * Download from URL and count bytes in a shared atomic counter.
     * This ensures we only count test traffic, not other device traffic.
     */
    private fun downloadAndCount(
        url: String,
        bytesCounter: AtomicLong,
        stageTimedOut: AtomicBoolean
    ): Long {
        val request = Request.Builder()
            .url(url)
            .header("Cache-Control", "no-cache, no-store")
            .build()

        val call = httpClient.newCall(request)
        activeCalls.add(call)
        var streamBytes = 0L
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) {
                    Log.w(TAG, "Download HTTP error: ${response.code}")
                    return 0L
                }
                val body = response.body ?: return 0L
                body.byteStream().use { inputStream ->
                    val buffer = ByteArray(16384)
                    var bytesRead: Int
                    while (inputStream.read(buffer).also { bytesRead = it } != -1) {
                        if (cancelled.get() || stageTimedOut.get()) break
                        streamBytes += bytesRead
                        bytesCounter.addAndGet(bytesRead.toLong())
                    }
                }
            }
        } catch (e: IOException) {
            if (!cancelled.get() && !stageTimedOut.get()) {
                Log.w(TAG, "Download stream error: ${e.message}")
            }
        } finally {
            activeCalls.remove(call)
        }
        return streamBytes
    }

    /**
     * Measure upload speed by sending data and counting actual bytes transmitted.
     * Streams a reusable 16KB buffer instead of allocating 8MB in heap memory.
     */
    private suspend fun measureUploadSpeed(
        url: String,
        targetBytes: Int = UPLOAD_SIZE_BYTES,
        onProgress: (speedMbps: Double, progress: Float) -> Unit
    ): Double = withContext(Dispatchers.IO) {
        val uploadTarget = targetBytes.coerceAtLeast(65_536)
        val chunkBuffer = ByteArray(16_384) { (it % 256).toByte() }
        val uploadStartTime = AtomicLong(0L)
        val uploadedBytes = AtomicLong(0L)
        val speedSamples = Collections.synchronizedList(mutableListOf<Double>())
        val requestBody = object : RequestBody() {
            override fun contentType() = "application/octet-stream".toMediaType()
            override fun contentLength() = -1L

            override fun writeTo(sink: BufferedSink) {
                val startMs = SystemClock.elapsedRealtime()
                uploadStartTime.compareAndSet(0L, startMs)
                var totalSent = 0
                var lastReportTime = uploadStartTime.get()
                var lastReportBytes = 0L

                while (totalSent < uploadTarget && !cancelled.get()) {
                    val nowLoop = SystemClock.elapsedRealtime()
                    if (nowLoop - startMs >= MAX_STAGE_DURATION_MS) break

                    val chunkSize = minOf(chunkBuffer.size, uploadTarget - totalSent)
                    sink.write(chunkBuffer, 0, chunkSize)
                    totalSent += chunkSize
                    val total = uploadedBytes.addAndGet(chunkSize.toLong())
                    val now = SystemClock.elapsedRealtime()
                    val intervalMs = now - lastReportTime

                    if (intervalMs >= SAMPLE_INTERVAL_MS) {
                        val intervalBytes = total - lastReportBytes
                        val speedMbps = bytesPerIntervalToMbps(intervalBytes, intervalMs)
                        if (speedMbps > 0.0) speedSamples.add(speedMbps)
                        val progress = maxOf(
                            total.toFloat() / uploadTarget,
                            (now - startMs).toFloat() / MAX_STAGE_DURATION_MS
                        ).coerceIn(0.05f, 0.95f)
                        onProgress(roundToTwoDecimals(speedMbps), progress)
                        lastReportTime = now
                        lastReportBytes = total
                    }
                }
                sink.flush()
            }
        }

        val request = Request.Builder()
            .url(url)
            .post(requestBody)
            .header("Cache-Control", "no-cache, no-store")
            .build()

        val call = httpClient.newCall(request)
        activeCalls.add(call)
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) {
                    Log.w(TAG, "Upload HTTP error: ${response.code}")
                    onProgress(0.0, 1.0f)
                    return@withContext 0.0
                }
            }

            val endTime = SystemClock.elapsedRealtime()
            val startTime = uploadStartTime.get().takeIf { it > 0L } ?: endTime
            val timeDeltaMs = (endTime - startTime).coerceAtLeast(1)
            val measuredSpeed = if (speedSamples.isNotEmpty()) {
                speedSamples.average()
            } else {
                bytesPerIntervalToMbps(uploadedBytes.get(), timeDeltaMs)
            }

            Log.d(TAG, "Upload: ${uploadedBytes.get()} bytes in ${timeDeltaMs}ms = ${roundToTwoDecimals(measuredSpeed)} Mbps")
            onProgress(roundToTwoDecimals(measuredSpeed), 1.0f)

            roundToTwoDecimals(measuredSpeed.coerceAtLeast(0.0))

        } catch (e: IOException) {
            if (!cancelled.get()) {
                Log.e(TAG, "Upload failed: ${e.message}")
            }
            onProgress(0.0, 1.0f)
            0.0
        } finally {
            activeCalls.remove(call)
        }
    }

    /**
     * Calculate stability index (0-1) based on ping, jitter, packet loss, and speeds.
     */
    private fun calculateStability(
        ping: Int, jitter: Double, packetLoss: Double,
        download: Double, upload: Double
    ): Double {
        val pingScore = 1.0 - (ping.coerceAtMost(500) / 500.0)
        val jitterScore = 1.0 - (jitter.coerceAtMost(100.0) / 100.0)
        val packetLossScore = 1.0 - (packetLoss / 100.0)
        val downloadScore = download.coerceAtMost(1000.0) / 1000.0
        val uploadScore = upload.coerceAtMost(500.0) / 500.0

        return roundToTwoDecimals(
            (pingScore * 0.25 + jitterScore * 0.15 + packetLossScore * 0.20 +
                    downloadScore * 0.25 + uploadScore * 0.15)
        )
    }

    private fun bytesPerIntervalToMbps(bytes: Long, intervalMs: Long): Double {
        if (bytes <= 0L || intervalMs <= 0L) return 0.0
        return bytes * 8.0 * 1000.0 / intervalMs / 1_000_000.0
    }

    private fun roundToTwoDecimals(value: Double): Double {
        return (value * 100).roundToInt() / 100.0
    }
}