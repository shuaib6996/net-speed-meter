package com.netspeedmeter.service;

/**
 * Foreground service that continuously monitors network speed using TrafficStats.
 * Runs a loop every second, calculates download/upload speeds, and updates LiveData.
 */
@kotlin.Metadata(mv = {1, 9, 0}, k = 1, xi = 48, d1 = {"\u0000\u0086\u0001\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0002\b\u0002\n\u0002\u0010\t\n\u0000\n\u0002\u0010\u0006\n\u0000\n\u0002\u0010\u000e\n\u0000\n\u0002\u0010\b\n\u0002\b\u0003\n\u0002\u0010\u000b\n\u0000\n\u0002\u0018\u0002\n\u0002\b\u0005\n\u0002\u0018\u0002\n\u0000\n\u0002\u0018\u0002\n\u0002\b\u0005\n\u0002\u0018\u0002\n\u0000\n\u0002\u0018\u0002\n\u0000\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0002\b\u0004\n\u0002\u0018\u0002\n\u0002\b\u0004\n\u0002\u0010\u0002\n\u0000\n\u0002\u0018\u0002\n\u0002\b\u000b\n\u0002\u0018\u0002\n\u0002\b\u0004\n\u0002\u0018\u0002\n\u0000\n\u0002\u0018\u0002\n\u0002\b\u0013\u0018\u0000 T2\u00020\u0001:\u0001TB\u0005\u00a2\u0006\u0002\u0010\u0002J\b\u0010%\u001a\u00020#H\u0002J\b\u0010&\u001a\u00020\u0004H\u0002J \u0010\'\u001a\u00020(2\u0006\u0010)\u001a\u00020\b2\u0006\u0010*\u001a\u00020\b2\u0006\u0010+\u001a\u00020\u0006H\u0002J\b\u0010,\u001a\u00020-H\u0002J\u0018\u0010.\u001a\u00020/2\u0006\u00100\u001a\u00020\b2\u0006\u00101\u001a\u00020\bH\u0002J\b\u00102\u001a\u00020-H\u0002J\u0018\u00103\u001a\u00020\u00062\u0006\u00104\u001a\u00020\u00062\u0006\u00105\u001a\u00020\u0006H\u0002J\u0011\u00106\u001a\u00020-H\u0082@\u00f8\u0001\u0000\u00a2\u0006\u0002\u00107J\u0010\u00108\u001a\u00020\b2\u0006\u00109\u001a\u00020\u0006H\u0002J\u001c\u0010:\u001a\u000e\u0012\u0004\u0012\u00020\b\u0012\u0004\u0012\u00020\b0;2\u0006\u0010<\u001a\u00020\u0006H\u0002J\b\u0010=\u001a\u00020-H\u0002J\b\u0010>\u001a\u00020\nH\u0002J\u0014\u0010?\u001a\u0004\u0018\u00010@2\b\u0010A\u001a\u0004\u0018\u00010BH\u0016J\b\u0010C\u001a\u00020-H\u0016J\b\u0010D\u001a\u00020-H\u0016J\"\u0010E\u001a\u00020\n2\b\u0010A\u001a\u0004\u0018\u00010B2\u0006\u0010F\u001a\u00020\n2\u0006\u0010G\u001a\u00020\nH\u0016J\u0012\u0010H\u001a\u00020-2\b\u0010I\u001a\u0004\u0018\u00010BH\u0016J\b\u0010J\u001a\u00020-H\u0002J\b\u0010K\u001a\u00020-H\u0002J\u0018\u0010L\u001a\u00020\u00062\u0006\u00100\u001a\u00020\u00062\u0006\u00101\u001a\u00020\bH\u0002J\b\u0010M\u001a\u00020-H\u0002J\u0018\u0010N\u001a\u00020-2\u0006\u0010O\u001a\u00020\u00042\u0006\u0010P\u001a\u00020\u0004H\u0002J\u0019\u0010Q\u001a\u00020-2\u0006\u0010R\u001a\u00020#H\u0082@\u00f8\u0001\u0000\u00a2\u0006\u0002\u0010SR\u000e\u0010\u0003\u001a\u00020\u0004X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0005\u001a\u00020\u0006X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0007\u001a\u00020\bX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\t\u001a\u00020\nX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u000b\u001a\u00020\nX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\f\u001a\u00020\bX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\r\u001a\u00020\u000eX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u000f\u001a\u00020\u0010X\u0082\u0004\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0011\u001a\u00020\u0004X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0012\u001a\u00020\nX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0013\u001a\u00020\u0004X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0014\u001a\u00020\u000eX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u0010\u0010\u0015\u001a\u0004\u0018\u00010\u0016X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0017\u001a\u00020\u0018X\u0082\u0004\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0019\u001a\u00020\u0004X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u001a\u001a\u00020\u0004X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u001b\u001a\u00020\u0004X\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u001c\u001a\u00020\u000eX\u0082\u000e\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u001d\u001a\u00020\u001eX\u0082\u0004\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u001f\u001a\u00020 X\u0082\u0004\u00a2\u0006\u0002\n\u0000R\u0014\u0010!\u001a\b\u0012\u0004\u0012\u00020#0\"X\u0082\u0004\u00a2\u0006\u0002\n\u0000R\u000e\u0010$\u001a\u00020\bX\u0082\u000e\u00a2\u0006\u0002\n\u0000\u0082\u0002\u0004\n\u0002\b\u0019\u00a8\u0006U"}, d2 = {"Lcom/netspeedmeter/service/NetworkMonitorService;", "Landroid/app/Service;", "()V", "adaptiveInterval", "", "cachedDbTotalMb", "", "cachedDbUsageDate", "", "consecutiveLowActivity", "", "consecutiveRealUploadSamples", "currentUsageDate", "dataSaverEnabled", "", "dbSaveMutex", "Lkotlinx/coroutines/sync/Mutex;", "lastDbSnapshotAtMs", "lastMeasuredPingMs", "lastPingAttemptAtMs", "lowPowerMode", "monitoringJob", "Lkotlinx/coroutines/Job;", "prefListener", "Landroid/content/SharedPreferences$OnSharedPreferenceChangeListener;", "previousRxBytes", "previousTime", "previousTxBytes", "screenOffMode", "screenReceiver", "Landroid/content/BroadcastReceiver;", "serviceScope", "Lkotlinx/coroutines/CoroutineScope;", "speedBuffer", "Lkotlin/collections/ArrayDeque;", "Lcom/netspeedmeter/service/SpeedData;", "unitPreference", "averageSpeedData", "calculateAdaptiveInterval", "createNotification", "Landroid/app/Notification;", "contentTitle", "contentText", "totalKbps", "createNotificationChannel", "", "createSpeedBitmap", "Landroid/graphics/Bitmap;", "value", "unit", "ensureOverlayRunningIfEnabled", "filterAckOnlyUpload", "downloadKbps", "uploadKbps", "flushPendingUsage", "(Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "formatDataUsage", "mb", "formatSpeedForDisplay", "Lkotlin/Pair;", "kbps", "maybeRefreshPing", "measureLightweightPingMs", "onBind", "Landroid/os/IBinder;", "intent", "Landroid/content/Intent;", "onCreate", "onDestroy", "onStartCommand", "flags", "startId", "onTaskRemoved", "rootIntent", "reloadPreferences", "scheduleSelfRestart", "speedToKbps", "startMonitoring", "updateAdaptiveInterval", "downloadBytesDelta", "uploadBytesDelta", "updateNotification", "speed", "(Lcom/netspeedmeter/service/SpeedData;Lkotlin/coroutines/Continuation;)Ljava/lang/Object;", "Companion", "app_debug"})
public final class NetworkMonitorService extends android.app.Service {
    @org.jetbrains.annotations.NotNull
    private final kotlinx.coroutines.CoroutineScope serviceScope = null;
    @org.jetbrains.annotations.Nullable
    private kotlinx.coroutines.Job monitoringJob;
    @org.jetbrains.annotations.NotNull
    private final kotlinx.coroutines.sync.Mutex dbSaveMutex = null;
    private long previousRxBytes = 0L;
    private long previousTxBytes = 0L;
    private long previousTime = 0L;
    @org.jetbrains.annotations.NotNull
    private final kotlin.collections.ArrayDeque<com.netspeedmeter.service.SpeedData> speedBuffer = null;
    private boolean lowPowerMode = false;
    @kotlin.jvm.Volatile
    private volatile boolean screenOffMode = false;
    @kotlin.jvm.Volatile
    private volatile boolean dataSaverEnabled = false;
    @kotlin.jvm.Volatile
    @org.jetbrains.annotations.NotNull
    private volatile java.lang.String unitPreference = "kbps";
    private long adaptiveInterval = 1000L;
    private int consecutiveLowActivity = 0;
    private int consecutiveRealUploadSamples = 0;
    @kotlin.jvm.Volatile
    private volatile int lastMeasuredPingMs = 0;
    private long lastPingAttemptAtMs = 0L;
    @org.jetbrains.annotations.NotNull
    private java.lang.String currentUsageDate = "";
    @org.jetbrains.annotations.NotNull
    private java.lang.String cachedDbUsageDate = "";
    private double cachedDbTotalMb = 0.0;
    private long lastDbSnapshotAtMs = 0L;
    @org.jetbrains.annotations.NotNull
    private final android.content.BroadcastReceiver screenReceiver = null;
    @org.jetbrains.annotations.NotNull
    private final android.content.SharedPreferences.OnSharedPreferenceChangeListener prefListener = null;
    @org.jetbrains.annotations.NotNull
    public static final java.lang.String NOTIFICATION_CHANNEL_ID = "network_monitor_channel";
    public static final int NOTIFICATION_ID = 101;
    public static final int BUFFER_SIZE = 5;
    @org.jetbrains.annotations.NotNull
    private static final java.lang.String TAG = "NetSpeedMeter:Service";
    private static final long PING_INTERVAL_MS = 10000L;
    private static final int PING_TIMEOUT_MS = 1500;
    @org.jetbrains.annotations.NotNull
    private static final androidx.lifecycle.MutableLiveData<com.netspeedmeter.service.SpeedData> speedLiveData = null;
    @kotlin.jvm.Volatile
    private static volatile long sessionMobileBytes = 0L;
    @kotlin.jvm.Volatile
    private static volatile long sessionWifiBytes = 0L;
    @kotlin.jvm.Volatile
    private static volatile long lastSavedMobileBytes = 0L;
    @kotlin.jvm.Volatile
    private static volatile long lastSavedWifiBytes = 0L;
    @org.jetbrains.annotations.NotNull
    public static final com.netspeedmeter.service.NetworkMonitorService.Companion Companion = null;
    
    public NetworkMonitorService() {
        super();
    }
    
    @java.lang.Override
    public void onCreate() {
    }
    
    private final void reloadPreferences() {
    }
    
    private final void ensureOverlayRunningIfEnabled() {
    }
    
    @java.lang.Override
    public int onStartCommand(@org.jetbrains.annotations.Nullable
    android.content.Intent intent, int flags, int startId) {
        return 0;
    }
    
    @java.lang.Override
    @org.jetbrains.annotations.Nullable
    public android.os.IBinder onBind(@org.jetbrains.annotations.Nullable
    android.content.Intent intent) {
        return null;
    }
    
    private final void startMonitoring() {
    }
    
    private final java.lang.Object flushPendingUsage(kotlin.coroutines.Continuation<? super kotlin.Unit> $completion) {
        return null;
    }
    
    private final void maybeRefreshPing() {
    }
    
    private final int measureLightweightPingMs() {
        return 0;
    }
    
    private final java.lang.Object updateNotification(com.netspeedmeter.service.SpeedData speed, kotlin.coroutines.Continuation<? super kotlin.Unit> $completion) {
        return null;
    }
    
    /**
     * Convert speed value from its native unit to kbps for consistent scaling.
     */
    private final double speedToKbps(double value, java.lang.String unit) {
        return 0.0;
    }
    
    /**
     * Format speed for notification display: auto-scale b → kb → mb.
     */
    private final kotlin.Pair<java.lang.String, java.lang.String> formatSpeedForDisplay(double kbps) {
        return null;
    }
    
    /**
     * Format data usage in human-readable form.
     */
    private final java.lang.String formatDataUsage(double mb) {
        return null;
    }
    
    private final double filterAckOnlyUpload(double downloadKbps, double uploadKbps) {
        return 0.0;
    }
    
    private final com.netspeedmeter.service.SpeedData averageSpeedData() {
        return null;
    }
    
    private final android.app.Notification createNotification(java.lang.String contentTitle, java.lang.String contentText, double totalKbps) {
        return null;
    }
    
    private final android.graphics.Bitmap createSpeedBitmap(java.lang.String value, java.lang.String unit) {
        return null;
    }
    
    @java.lang.Override
    public void onTaskRemoved(@org.jetbrains.annotations.Nullable
    android.content.Intent rootIntent) {
    }
    
    private final void createNotificationChannel() {
    }
    
    @java.lang.Override
    public void onDestroy() {
    }
    
    private final void scheduleSelfRestart() {
    }
    
    /**
     * Calculate adaptive interval based on power state and network activity.
     * Returns interval in milliseconds.
     */
    private final long calculateAdaptiveInterval() {
        return 0L;
    }
    
    /**
     * Update adaptive interval based on network activity.
     * If network is idle for consecutive cycles, increase interval to save battery.
     */
    private final void updateAdaptiveInterval(long downloadBytesDelta, long uploadBytesDelta) {
    }
    
    public static final long getLastSavedMobileBytes() {
        return 0L;
    }
    
    public static final long getLastSavedWifiBytes() {
        return 0L;
    }
    
    public static final long getSessionMobileBytes() {
        return 0L;
    }
    
    public static final long getSessionWifiBytes() {
        return 0L;
    }
    
    public static final void setLastSavedMobileBytes(long p0) {
    }
    
    public static final void setLastSavedWifiBytes(long p0) {
    }
    
    public static final void setSessionMobileBytes(long p0) {
    }
    
    public static final void setSessionWifiBytes(long p0) {
    }
    
    @kotlin.Metadata(mv = {1, 9, 0}, k = 1, xi = 48, d1 = {"\u0000.\n\u0002\u0018\u0002\n\u0002\u0010\u0000\n\u0002\b\u0002\n\u0002\u0010\b\n\u0000\n\u0002\u0010\u000e\n\u0002\b\u0002\n\u0002\u0010\t\n\u0002\b\u0015\n\u0002\u0018\u0002\n\u0002\u0018\u0002\n\u0002\b\u0003\b\u0086\u0003\u0018\u00002\u00020\u0001B\u0007\b\u0002\u00a2\u0006\u0002\u0010\u0002R\u000e\u0010\u0003\u001a\u00020\u0004X\u0086T\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0005\u001a\u00020\u0006X\u0086T\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u0007\u001a\u00020\u0004X\u0086T\u00a2\u0006\u0002\n\u0000R\u000e\u0010\b\u001a\u00020\tX\u0082T\u00a2\u0006\u0002\n\u0000R\u000e\u0010\n\u001a\u00020\u0004X\u0082T\u00a2\u0006\u0002\n\u0000R\u000e\u0010\u000b\u001a\u00020\u0006X\u0082T\u00a2\u0006\u0002\n\u0000R$\u0010\f\u001a\u00020\t8\u0006@\u0006X\u0087\u000e\u00a2\u0006\u0014\n\u0000\u0012\u0004\b\r\u0010\u0002\u001a\u0004\b\u000e\u0010\u000f\"\u0004\b\u0010\u0010\u0011R$\u0010\u0012\u001a\u00020\t8\u0006@\u0006X\u0087\u000e\u00a2\u0006\u0014\n\u0000\u0012\u0004\b\u0013\u0010\u0002\u001a\u0004\b\u0014\u0010\u000f\"\u0004\b\u0015\u0010\u0011R$\u0010\u0016\u001a\u00020\t8\u0006@\u0006X\u0087\u000e\u00a2\u0006\u0014\n\u0000\u0012\u0004\b\u0017\u0010\u0002\u001a\u0004\b\u0018\u0010\u000f\"\u0004\b\u0019\u0010\u0011R$\u0010\u001a\u001a\u00020\t8\u0006@\u0006X\u0087\u000e\u00a2\u0006\u0014\n\u0000\u0012\u0004\b\u001b\u0010\u0002\u001a\u0004\b\u001c\u0010\u000f\"\u0004\b\u001d\u0010\u0011R\u0017\u0010\u001e\u001a\b\u0012\u0004\u0012\u00020 0\u001f\u00a2\u0006\b\n\u0000\u001a\u0004\b!\u0010\"\u00a8\u0006#"}, d2 = {"Lcom/netspeedmeter/service/NetworkMonitorService$Companion;", "", "()V", "BUFFER_SIZE", "", "NOTIFICATION_CHANNEL_ID", "", "NOTIFICATION_ID", "PING_INTERVAL_MS", "", "PING_TIMEOUT_MS", "TAG", "lastSavedMobileBytes", "getLastSavedMobileBytes$annotations", "getLastSavedMobileBytes", "()J", "setLastSavedMobileBytes", "(J)V", "lastSavedWifiBytes", "getLastSavedWifiBytes$annotations", "getLastSavedWifiBytes", "setLastSavedWifiBytes", "sessionMobileBytes", "getSessionMobileBytes$annotations", "getSessionMobileBytes", "setSessionMobileBytes", "sessionWifiBytes", "getSessionWifiBytes$annotations", "getSessionWifiBytes", "setSessionWifiBytes", "speedLiveData", "Landroidx/lifecycle/MutableLiveData;", "Lcom/netspeedmeter/service/SpeedData;", "getSpeedLiveData", "()Landroidx/lifecycle/MutableLiveData;", "app_debug"})
    public static final class Companion {
        
        private Companion() {
            super();
        }
        
        @org.jetbrains.annotations.NotNull
        public final androidx.lifecycle.MutableLiveData<com.netspeedmeter.service.SpeedData> getSpeedLiveData() {
            return null;
        }
        
        public final long getSessionMobileBytes() {
            return 0L;
        }
        
        @kotlin.jvm.JvmStatic
        @java.lang.Deprecated
        public static void getSessionMobileBytes$annotations() {
        }
        
        public final void setSessionMobileBytes(long p0) {
        }
        
        public final long getSessionWifiBytes() {
            return 0L;
        }
        
        @kotlin.jvm.JvmStatic
        @java.lang.Deprecated
        public static void getSessionWifiBytes$annotations() {
        }
        
        public final void setSessionWifiBytes(long p0) {
        }
        
        public final long getLastSavedMobileBytes() {
            return 0L;
        }
        
        @kotlin.jvm.JvmStatic
        @java.lang.Deprecated
        public static void getLastSavedMobileBytes$annotations() {
        }
        
        public final void setLastSavedMobileBytes(long p0) {
        }
        
        public final long getLastSavedWifiBytes() {
            return 0L;
        }
        
        @kotlin.jvm.JvmStatic
        @java.lang.Deprecated
        public static void getLastSavedWifiBytes$annotations() {
        }
        
        public final void setLastSavedWifiBytes(long p0) {
        }
    }
}