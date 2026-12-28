package com.netspeedmeter.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import com.netspeedmeter.engine.BackgroundScheduler
import com.netspeedmeter.service.NetworkMonitorService
import com.netspeedmeter.service.OverlayService

/**
 * Receives BOOT_COMPLETED and starts the foreground service and overlay if needed.
 */
class BootReceiver : BroadcastReceiver() {

    companion object {
        const val ACTION_RESTART_MONITOR = "com.netspeedmeter.action.RESTART_MONITOR"
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == "android.intent.action.QUICKBOOT_POWERON" ||
            intent.action == ACTION_RESTART_MONITOR) {

            val serviceEnabled = com.netspeedmeter.engine.SettingsManager.isServiceEnabled(context)
            val isBootAction = intent.action == Intent.ACTION_BOOT_COMPLETED ||
                intent.action == "android.intent.action.QUICKBOOT_POWERON"
            val autoStartEnabled = com.netspeedmeter.engine.SettingsManager.isAutoStartEnabled(context)
            if (!serviceEnabled || (isBootAction && !autoStartEnabled)) return

            // Start foreground service (which also starts OverlayService safely if enabled)
            val serviceIntent = Intent(context, NetworkMonitorService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }

            // On pre-Android O, OverlayService can also be started directly if needed
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O && OverlayService.isEnabled(context)) {
                val hasOverlayPermission = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    Settings.canDrawOverlays(context)
                } else {
                    true
                }
                if (hasOverlayPermission) {
                    context.startService(Intent(context, OverlayService::class.java))
                }
            }

            // Schedule background workers
            BackgroundScheduler.scheduleAll(context)
        }
    }
}