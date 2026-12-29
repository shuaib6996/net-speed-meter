import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppSettings,
  DataLimitScope,
  DataUsageEntity,
  LiveSpeedState,
  NetworkInfo,
  PanelId,
  SpeedTestHistoryEntity,
  SpeedTestProgress,
  SpeedTestResult,
  SpeedUnit,
  TestStage,
  ToastMessage,
} from './types/models';
import {
  addTestHistory,
  appendSpeedLog,
  clearAllData,
  deleteDataUsageByDates,
  deleteTestHistoryByIds,
  filterUsageSinceDate,
  getDataUsageHistory,
  getTestHistory,
  getTodayDataUsage,
  loadSettings,
  updateSetting,
} from './services/storage';
import {
  detectConnectionType,
  detectSignalStrength,
  estimateLiveBrowserMetrics,
  fetchNetworkInfo,
} from './services/networkInfo';
import { runSpeedTest } from './services/speedTestEngine';
import { NetworkBackground } from './components/NetworkBackground';
import { OnboardingOverlay } from './components/OnboardingOverlay';
import { HomePanel } from './components/HomePanel';
import { TestPanel } from './components/TestPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { SpeedOverlayPill } from './components/SpeedOverlayPill';
import { Toast } from './components/Toast';
import { ConfirmModal } from './components/ConfirmModal';
import { AppIcon3D, Icon3DBadge } from './components/Icon3D';
import { CardAccent } from './components/TiltCard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineBanner } from './components/OfflineBanner';
import { ShareCardModal } from './components/ShareCardModal';
import { TestResultModal } from './components/TestResultModal';
import {
  exportBackupJSON,
  exportTestHistoryCSV,
  importBackupJSON,
} from './services/backup';
import {
  callCheckPermissionStatus,
  callCompleteOnboarding,
  convertNativeUsageMbToBytes,
  getNativeBridge,
  isNativeAndroid,
  loadNativeSettings,
  NativePermissionStatus,
  normalizeSpeedUnit,
  parseBridgePayload,
  sanitizeNativeUsageHistory,
} from './services/androidBridge';
import { convertToKbps, getTodayKey } from './utils/formatters';
import { getDailyDataLimitStatus } from './utils/speedInsights';

const MAX_GRAPH_POINTS = 80;

const PANEL_TITLES: Record<PanelId, string> = {
  panelHome: 'Overview',
  panelTest: 'Speed Test',
  panelHistory: 'History & Usage',
  panelSettings: 'Settings',
};

interface PendingConfirm {
  title: string;
  message: string;
  confirmLabel: string;
  action: () => void;
}

const NAV_ACCENTS: Record<PanelId, CardAccent> = {
  panelHome: 'teal',
  panelTest: 'violet',
  panelHistory: 'blue',
  panelSettings: 'amber',
};

const BrandMark = () => <AppIcon3D size="sm" />;

const NavIcon = ({ panel }: { panel: PanelId }) => {
  if (panel === 'panelHome') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </svg>
    );
  }
  if (panel === 'panelTest') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 14l4-4" />
        <path d="M3.34 19a10 10 0 1 1 17.32 0" />
      </svg>
    );
  }
  if (panel === 'panelHistory') {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
};

const NAV_ITEMS: Array<{ id: PanelId; label: string; shortLabel: string }> = [
  { id: 'panelHome', label: 'Overview', shortLabel: 'Home' },
  { id: 'panelTest', label: 'Speed Test', shortLabel: 'Test' },
  { id: 'panelHistory', label: 'History & Usage', shortLabel: 'History' },
  { id: 'panelSettings', label: 'Settings', shortLabel: 'Settings' },
];

export function App() {
  const nativeMode = isNativeAndroid();
  const [settings, setSettings] = useState<AppSettings>(() =>
    nativeMode ? loadNativeSettings(loadSettings()) : loadSettings()
  );
  const [isMonitoringActive, setIsMonitoringActive] = useState<boolean>(() => {
    const initial = nativeMode ? loadNativeSettings(loadSettings()) : loadSettings();
    return initial.serviceEnabled && (nativeMode || initial.autoStart);
  });
  const [activePanel, setActivePanel] = useState<PanelId>('panelHome');
  const [historyInitialView, setHistoryInitialView] = useState<'dataUsage' | 'areaTest'>('dataUsage');
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() =>
    nativeMode ? false : !loadSettings().onboardingComplete
  );
  const onboardingSkippedRef = useRef<boolean>(
    (() => {
      try {
        return (
          typeof sessionStorage !== 'undefined' &&
          sessionStorage.getItem('netspeed_onboarding_skipped') === '1'
        );
      } catch {
        return false;
      }
    })()
  );
  const [nativeNotifPerm, setNativeNotifPerm] = useState<{
    needed: boolean;
    granted: boolean;
  }>({ needed: nativeMode, granted: !nativeMode });

  const [networkInfo, setNetworkInfo] = useState<NetworkInfo>(() => ({
    connectionType: detectConnectionType(),
    signalStrength: detectSignalStrength(),
    ispName: 'Local Network',
    serverLocation: 'Global CDN',
  }));

  const [liveSpeed, setLiveSpeed] = useState<LiveSpeedState>(() => {
    const initial = estimateLiveBrowserMetrics();
    return {
      downloadSpeed: initial.downloadKbps,
      uploadSpeed: initial.uploadKbps,
      ping: initial.pingMs,
      unit: 'kbps',
    };
  });

  const [todayUsage, setTodayUsage] = useState<DataUsageEntity>(() => getTodayDataUsage());
  const [testHistory, setTestHistory] = useState<SpeedTestHistoryEntity[]>(() => getTestHistory());
  const [dataUsage, setDataUsage] = useState<DataUsageEntity[]>(() =>
    getDataUsageHistory(180, settings.trackingStartDate)
  );
  const trackingStartDateRef = useRef<string>(settings.trackingStartDate);
  const lastLimitAlertLevelRef = useRef<'ok' | 'warning' | 'exceeded'>('ok');
  const deleteSyncTimerRef = useRef<number | undefined>(undefined);
  const [shareModalResult, setShareModalResult] = useState<SpeedTestResult | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);
  const returnToResultRef = useRef(false);
  const activePanelRef = useRef<PanelId>('panelHome');

  // Speed test state
  const [stage, setStage] = useState<TestStage>('idle');
  const [isTesting, setIsTesting] = useState(false);
  const [progress, setProgress] = useState<SpeedTestProgress | null>(null);
  const [graphPoints, setGraphPoints] = useState<number[]>([]);
  const [lastResult, setLastResult] = useState<SpeedTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const preTestLiveSpeedRef = useRef<LiveSpeedState>(liveSpeed);
  const lastStageRef = useRef<TestStage>('idle');

  // Toast & confirm modal
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | undefined>(undefined);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  const showToast = useCallback((text: string, type: 'success' | 'error' | 'info' = 'info') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, type });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (deleteSyncTimerRef.current) window.clearTimeout(deleteSyncTimerRef.current);
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    activePanelRef.current = activePanel;
  }, [activePanel]);

  useEffect(() => {
    trackingStartDateRef.current = settings.trackingStartDate;
  }, [settings.trackingStartDate]);

  useEffect(() => {
    const status = getDailyDataLimitStatus(
      todayUsage,
      settings.dailyDataLimitBytes,
      settings.dailyDataScope
    );
    if (!status.enabled) {
      lastLimitAlertLevelRef.current = 'ok';
      return;
    }
    const prev = lastLimitAlertLevelRef.current;
    lastLimitAlertLevelRef.current = status.level;
    if (status.level === 'exceeded' && prev !== 'exceeded') {
      showToast(`Daily ${status.scopeLabel} limit reached!`, 'error');
    } else if (status.level === 'warning' && prev === 'ok') {
      showToast(`Daily ${status.scopeLabel} usage reached 80%`, 'info');
    }
  }, [todayUsage, settings.dailyDataLimitBytes, settings.dailyDataScope, showToast]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.darkMode ? 'dark' : 'light');
  }, [settings.darkMode]);

  const refreshAllData = useCallback(async (forceGeoRefresh: boolean = false) => {
    const bridge = getNativeBridge();
    if (bridge) {
      bridge.getCurrentSpeed?.();
      bridge.getDataUsage?.();
      bridge.getDataUsageHistory?.(180);
      bridge.getHistory?.();
      bridge.getNetworkInfo?.();
      return;
    }

    const info = await fetchNetworkInfo(forceGeoRefresh);
    setNetworkInfo(info);
    setTodayUsage(getTodayDataUsage());
    setTestHistory(getTestHistory());
    setDataUsage(getDataUsageHistory(180, trackingStartDateRef.current));
    const est = estimateLiveBrowserMetrics();
    if (est.downloadKbps > 0) {
      setLiveSpeed({
        downloadSpeed: est.downloadKbps,
        uploadSpeed: est.uploadKbps,
        ping: est.pingMs,
        unit: 'kbps',
      });
    }
  }, []);

  useEffect(() => {
    const bridge = getNativeBridge();
    if (!bridge) {
      void fetchNetworkInfo().then(setNetworkInfo);
      return;
    }

    window.onSpeedUpdate = (raw) => {
      const s = parseBridgePayload<{
        downloadSpeed?: number;
        uploadSpeed?: number;
        ping?: number;
        unit?: string;
      }>(raw);
      if (!s) return;
      const unit = normalizeSpeedUnit(s.unit);
      setLiveSpeed({
        downloadSpeed: convertToKbps(s.downloadSpeed || 0, unit),
        uploadSpeed: convertToKbps(s.uploadSpeed || 0, unit),
        ping: s.ping || 0,
        unit: 'kbps',
      });
    };

    window.onDataUsageResult = (raw) => {
      const u = parseBridgePayload<{
        mobileData?: number;
        wifiData?: number;
        totalData?: number;
        date?: string;
      }>(raw);
      if (!u) return;
      setTodayUsage(convertNativeUsageMbToBytes(u));
    };
    window.onDataUsageUpdate = window.onDataUsageResult;

    window.onDataUsageHistory = (raw) => {
      const rows = parseBridgePayload<unknown[]>(raw);
      if (Array.isArray(rows)) {
        const sanitized = sanitizeNativeUsageHistory(rows);
        setDataUsage(filterUsageSinceDate(sanitized, trackingStartDateRef.current));
      }
    };

    window.onHistoryResult = (raw) => {
      const rows = parseBridgePayload<SpeedTestHistoryEntity[]>(raw);
      if (!Array.isArray(rows)) return;
      setTestHistory(
        rows.map((item, idx) => ({
          ...item,
          id: item.id || item.timestamp || idx + 1,
        }))
      );
    };

    window.onNetworkInfo = (raw) => {
      const info = parseBridgePayload<NetworkInfo>(raw);
      if (!info) return;
      setNetworkInfo((prev) => ({
        connectionType: info.connectionType || prev.connectionType,
        signalStrength: info.signalStrength || prev.signalStrength,
        ispName: info.ispName || prev.ispName,
        serverLocation: info.serverLocation || prev.serverLocation,
        externalIp: info.externalIp || prev.externalIp,
      }));
    };

    window.onOverlayStateChanged = (enabled) => {
      setSettings((prev) => updateSetting('overlayEnabled', Boolean(enabled)));
    };

    window.onHistoryCleared = () => {
      setTestHistory([]);
      setDataUsage([]);
      setTodayUsage({
        date: getTodayKey(),
        mobileData: 0,
        wifiData: 0,
        totalData: 0,
      });
      showToast('All history cleared', 'success');
    };

    window.onMonitorRestarted = () => {
      showToast('Monitor restarted', 'success');
      void refreshAllData(true);
    };

    window.onPermissionStatus = (raw) => {
      const status = parseBridgePayload<NativePermissionStatus>(raw);
      if (!status) return;
      const needed = Boolean(status.notification?.needed);
      const granted = Boolean(status.notification?.granted);
      setNativeNotifPerm({ needed, granted });
      const notifBlocked = needed && !granted;
      const skipped = Boolean(onboardingSkippedRef.current);
      setShowOnboarding(!skipped && (!status.onboardingComplete || notifBlocked));
      if (status.onboardingComplete && !notifBlocked) {
        void refreshAllData(false);
      }
    };

    window.onPermissionResult = (type, granted) => {
      const normalizedType = String(type || '').trim().toLowerCase();
      if (
        normalizedType === 'notification' ||
        normalizedType === 'notifications' ||
        normalizedType === 'post_notifications'
      ) {
        const isGranted =
          granted === true || String(granted).trim().toLowerCase() === 'true';
        setNativeNotifPerm((prev) => ({ ...prev, granted: isGranted }));
        if (!isGranted) {
          showToast('Notification permission denied — allow it in Settings if needed', 'info');
        }
      }
    };

    window.onOnboardingComplete = () => {
      setSettings((prev) => updateSetting('onboardingComplete', true));
      setShowOnboarding(false);
      void refreshAllData(true);
    };

    window.backendReady = () => {
      setSettings((prev) => loadNativeSettings(prev));
      void refreshAllData(false);
      callCheckPermissionStatus();
    };

    setSettings((prev) => loadNativeSettings(prev));
    void refreshAllData(false);
    callCheckPermissionStatus();
    const initPermTimer = window.setTimeout(() => {
      callCheckPermissionStatus();
    }, 300);

    return () => {
      window.clearTimeout(initPermTimer);
    };
  }, [refreshAllData, showToast]);

  useEffect(() => {
    if (!nativeMode || !showOnboarding) return;
    let recheckTimer: number | undefined;
    const recheck = () => {
      if (document.visibilityState === 'hidden') return;
      if (recheckTimer) window.clearTimeout(recheckTimer);
      recheckTimer = window.setTimeout(() => {
        callCheckPermissionStatus();
      }, 250);
    };
    window.addEventListener('pageshow', recheck);
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      if (recheckTimer) window.clearTimeout(recheckTimer);
      window.removeEventListener('pageshow', recheck);
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [nativeMode, showOnboarding]);

  useEffect(() => {
    if (nativeMode) return;
    if (!settings.serviceEnabled || !isMonitoringActive) return;
    const poll = () => {
      const connType = detectConnectionType();
      const sig = detectSignalStrength();
      setNetworkInfo((prev) => ({ ...prev, connectionType: connType, signalStrength: sig }));

      if (!isTesting && stage !== 'complete') {
        const est = estimateLiveBrowserMetrics();
        if (est.downloadKbps > 0) {
          setLiveSpeed({
            downloadSpeed: est.downloadKbps,
            uploadSpeed: est.uploadKbps,
            ping: est.pingMs,
            unit: 'kbps',
          });
        }
      }
    };
    poll();
    const intervalId = window.setInterval(poll, 3000);
    return () => window.clearInterval(intervalId);
  }, [nativeMode, settings.serviceEnabled, isMonitoringActive, isTesting, stage]);

  const switchPanel = (panel: PanelId, targetHistoryView?: 'dataUsage' | 'areaTest') => {
    if (panel === 'panelHistory') {
      setHistoryInitialView(targetHistoryView || 'dataUsage');
    }
    setActivePanel(panel);
    const bridge = getNativeBridge();
    if (bridge) {
      if (panel === 'panelHome') {
        bridge.getDataUsage?.();
        bridge.getHistory?.();
      } else if (panel === 'panelHistory') {
        bridge.getHistory?.();
        bridge.getDataUsageHistory?.(180);
      }
      return;
    }
    if (panel === 'panelHome') {
      setTodayUsage(getTodayDataUsage());
      setTestHistory(getTestHistory());
    } else if (panel === 'panelHistory') {
      setTestHistory(getTestHistory());
      setDataUsage(getDataUsageHistory(180, trackingStartDateRef.current));
    }
  };

  const handleToggleSetting = (key: keyof AppSettings) => {
    const nextVal = !settings[key];
    const bridge = getNativeBridge();
    if (bridge) {
      if (key === 'overlayEnabled') {
        bridge.toggleOverlay?.(Boolean(nextVal));
        return;
      }
      if (key === 'serviceEnabled') {
        bridge.toggleService?.(Boolean(nextVal));
      } else if (key === 'autoStart' || key === 'darkMode' || key === 'dataSaver') {
        bridge.saveSettings?.(key, String(nextVal));
      }
    }

    const next = updateSetting(key, nextVal as never);
    setSettings(next);
    if (key === 'serviceEnabled') {
      setIsMonitoringActive(Boolean(nextVal));
    } else if (key === 'autoStart' && nextVal && next.serviceEnabled) {
      setIsMonitoringActive(true);
    }
  };

  const handleUnitChange = (unit: SpeedUnit) => {
    const next = updateSetting('unitPreference', unit);
    setSettings(next);
    getNativeBridge()?.saveSettings?.('unitPreference', unit);
  };

  const handleDataLimitChange = (bytes: number) => {
    const next = updateSetting('dailyDataLimitBytes', bytes);
    setSettings(next);
    getNativeBridge()?.saveSettings?.('dailyDataLimitBytes', String(bytes));
    showToast(bytes > 0 ? 'Daily data limit updated' : 'Daily data limit turned off', 'success');
  };

  const handleDataLimitScopeChange = (scope: DataLimitScope) => {
    const next = updateSetting('dailyDataScope', scope);
    setSettings(next);
    getNativeBridge()?.saveSettings?.('dailyDataScope', scope);
  };

  const handleTrackingStartDateChange = (dateStr: string) => {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
    const today = getTodayKey();
    const safeDate = dateStr > today ? today : dateStr;
    trackingStartDateRef.current = safeDate;
    const next = updateSetting('trackingStartDate', safeDate);
    setSettings(next);
    getNativeBridge()?.saveSettings?.('trackingStartDate', safeDate);
    const bridge = getNativeBridge();
    if (bridge?.getDataUsageHistory) {
      bridge.getDataUsageHistory(180);
    } else {
      setDataUsage(getDataUsageHistory(180, safeDate));
    }
    showToast('Usage start date updated', 'success');
  };

  const handleExportCSV = () => {
    if (testHistory.length === 0) {
      showToast('No test history to export yet', 'info');
      return;
    }
    exportTestHistoryCSV(testHistory);
    showToast('CSV report downloaded', 'success');
  };

  const handleExportJSON = () => {
    exportBackupJSON(settings, testHistory, dataUsage);
    showToast('Backup file downloaded', 'success');
  };

  const handleImportJSON = async (file: File) => {
    try {
      const text = await file.text();
      const summary = importBackupJSON(text);
      setTestHistory(summary.testHistory);
      trackingStartDateRef.current = summary.settings.trackingStartDate;
      setDataUsage(filterUsageSinceDate(summary.dataUsage, summary.settings.trackingStartDate));
      setTodayUsage(getTodayDataUsage());
      setSettings(summary.settings);
      const bridge = getNativeBridge();
      if (bridge?.saveSettings) {
        bridge.saveSettings('unitPreference', summary.settings.unitPreference);
        bridge.saveSettings('dailyDataLimitBytes', String(summary.settings.dailyDataLimitBytes));
        bridge.saveSettings('dailyDataScope', summary.settings.dailyDataScope);
        bridge.saveSettings('dataSaver', String(summary.settings.dataSaver));
        bridge.saveSettings('selectedServerId', summary.settings.selectedServerId);
        bridge.saveSettings('trackingStartDate', summary.settings.trackingStartDate);
      }
      showToast(
        `Restored ${summary.testsAdded} tests & ${summary.usageDaysMerged} usage days`,
        'success'
      );
    } catch (err) {
      showToast((err as Error)?.message || 'Could not import backup file', 'error');
    }
  };

  const handleSelectServer = (id: string) => {
    const next = updateSetting('selectedServerId', id);
    setSettings(next);
    const bridge = getNativeBridge();
    bridge?.saveSettings?.('selectedServerId', id);
    bridge?.selectServer?.(id);
  };

  const handleRestartMonitor = () => {
    const next = updateSetting('serviceEnabled', true);
    setSettings(next);
    setIsMonitoringActive(true);
    const bridge = getNativeBridge();
    if (bridge?.restartMonitorService) {
      bridge.restartMonitorService();
    } else {
      bridge?.toggleService?.(true);
      void refreshAllData(true);
      showToast('Monitor restarted', 'success');
    }
  };

  const handleCompleteOnboarding = () => {
    const next = updateSetting('onboardingComplete', true);
    setSettings(next);
    setShowOnboarding(false);
    if (!callCompleteOnboarding()) {
      void refreshAllData(true);
    }
  };

  const handleSkipOnboarding = () => {
    onboardingSkippedRef.current = true;
    try {
      sessionStorage.setItem('netspeed_onboarding_skipped', '1');
    } catch {
      // Ignore storage restrictions
    }
    setShowOnboarding(false);
  };

  const syncUsageState = () => {
    setDataUsage(getDataUsageHistory(180, trackingStartDateRef.current));
    setTodayUsage(getTodayDataUsage());
  };

  const handleStartTest = () => {
    if (isTesting) return;
    preTestLiveSpeedRef.current = liveSpeed;
    lastStageRef.current = 'ping';

    setTestError(null);
    setLastResult(null);
    setShowResultModal(false);
    setGraphPoints([]);
    setStage('ping');
    setIsTesting(true);
    setProgress({ stage: 'ping', progress: 0, pingMs: 0 });

    const bridge = getNativeBridge();
    if (bridge?.startSpeedTest) {
      window.onSpeedTestProgress = (raw) => {
        const p = parseBridgePayload<SpeedTestProgress>(raw);
        if (!p) return;
        const prevStage = lastStageRef.current;
        lastStageRef.current = p.stage;
        setStage(p.stage);
        setProgress(p);

        if (p.stage === 'download' || p.stage === 'upload') {
          const spd = p.currentSpeed ?? 0;
          if (prevStage !== p.stage) {
            setGraphPoints([spd]);
          } else {
            setGraphPoints((prev) => [...prev, spd].slice(-MAX_GRAPH_POINTS));
          }
          setLiveSpeed((prev) => ({
            ...prev,
            downloadSpeed: p.stage === 'download' ? spd * 1000 : prev.downloadSpeed,
            uploadSpeed:
              p.stage === 'download' && prevStage !== 'download'
                ? 0
                : p.stage === 'upload'
                  ? spd * 1000
                  : prev.uploadSpeed,
            unit: 'kbps',
          }));
        } else if (p.stage === 'ping' && p.pingMs) {
          setLiveSpeed((prev) => ({ ...prev, ping: p.pingMs || prev.ping }));
        }
      };

      window.onSpeedTestResult = (raw) => {
        const res = parseBridgePayload<SpeedTestResult>(raw);
        lastStageRef.current = 'complete';
        setIsTesting(false);
        if (!res) return;

        if (res.error) {
          setTestError(res.error);
          setStage('idle');
          setProgress(null);
          setGraphPoints([]);
          setLiveSpeed(preTestLiveSpeedRef.current);
          return;
        }
        setLastResult(res);
        setStage('complete');
        setLiveSpeed({
          downloadSpeed: res.downloadResult * 1000,
          uploadSpeed: res.uploadResult * 1000,
          ping: res.pingScore,
          unit: 'kbps',
        });
        setNetworkInfo((prev) => ({
          ...prev,
          ispName: res.ispName || prev.ispName,
          connectionType: res.connectionType || prev.connectionType,
          serverLocation: res.serverLocation || prev.serverLocation,
        }));
        bridge.getHistory?.();
        bridge.getDataUsage?.();
        bridge.getDataUsageHistory?.(180);
        if (activePanelRef.current === 'panelHome') {
          setShowResultModal(true);
        }
      };

      window.onSpeedTestCancelled = () => {
        lastStageRef.current = 'idle';
        setIsTesting(false);
        setStage('idle');
        setProgress(null);
        setGraphPoints([]);
        setLiveSpeed(preTestLiveSpeedRef.current);
      };

      bridge.selectServer?.(settings.selectedServerId);
      bridge.startSpeedTest();
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    void runSpeedTest(settings.selectedServerId, settings.dataSaver, controller.signal, {
      onProgress: (p) => {
        const prevStage = lastStageRef.current;
        lastStageRef.current = p.stage;

        setStage(p.stage);
        setProgress(p);

        if (p.stage === 'download' || p.stage === 'upload') {
          const spd = p.currentSpeed ?? 0;
          if (prevStage !== p.stage) {
            setGraphPoints([spd]);
          } else {
            setGraphPoints((prev) => [...prev, spd].slice(-MAX_GRAPH_POINTS));
          }

          setLiveSpeed((prev) => ({
            ...prev,
            downloadSpeed: p.stage === 'download' ? spd * 1000 : prev.downloadSpeed,
            uploadSpeed:
              p.stage === 'download' && prevStage !== 'download'
                ? 0
                : p.stage === 'upload'
                  ? spd * 1000
                  : prev.uploadSpeed,
            unit: 'kbps',
          }));
        } else if (p.stage === 'ping' && p.pingMs) {
          setLiveSpeed((prev) => ({ ...prev, ping: p.pingMs || prev.ping }));
        }
      },
      onResult: (res) => {
        abortControllerRef.current = null;
        lastStageRef.current = 'complete';
        setIsTesting(false);
        syncUsageState();

        if (res.error) {
          setTestError(res.error);
          setStage('idle');
          setProgress(null);
          setGraphPoints([]);
          setLiveSpeed(preTestLiveSpeedRef.current);
          return;
        }
        setLastResult(res);
        setStage('complete');
        setLiveSpeed({
          downloadSpeed: res.downloadResult * 1000,
          uploadSpeed: res.uploadResult * 1000,
          ping: res.pingScore,
          unit: 'kbps',
        });
        if (!res.isSimulated) {
          setNetworkInfo((prev) => ({
            ...prev,
            ispName: res.ispName || prev.ispName,
            connectionType: res.connectionType || prev.connectionType,
            serverLocation: res.serverLocation || prev.serverLocation,
          }));
        }
        appendSpeedLog({
          timestamp: res.timestamp || Date.now(),
          downloadSpeed: res.downloadResult,
          uploadSpeed: res.uploadResult,
          ping: res.pingScore,
        });
        addTestHistory({
          timestamp: res.timestamp || Date.now(),
          downloadResult: res.downloadResult,
          uploadResult: res.uploadResult,
          pingScore: res.pingScore,
          jitter: res.jitter,
          packetLoss: res.packetLoss,
          stabilityIndex: res.stabilityIndex,
          ispName: res.ispName,
          connectionType: res.connectionType,
          serverLocation: res.serverLocation,
          isSimulated: res.isSimulated,
        });
        setTestHistory(getTestHistory());
        if (activePanelRef.current === 'panelHome') {
          setShowResultModal(true);
        }
      },
      onCancelled: () => {
        abortControllerRef.current = null;
        lastStageRef.current = 'idle';
        setIsTesting(false);
        setStage('idle');
        setProgress(null);
        setGraphPoints([]);
        setLiveSpeed(preTestLiveSpeedRef.current);
        syncUsageState();
      },
    });
  };

  const handleCancelTest = () => {
    const bridge = getNativeBridge();
    if (bridge?.cancelSpeedTest) {
      bridge.cancelSpeedTest();
      return;
    }
    abortControllerRef.current?.abort();
  };

  const handleShareResult = (res: SpeedTestResult) => {
    if (showResultModal) {
      returnToResultRef.current = true;
      setShowResultModal(false);
    } else {
      returnToResultRef.current = false;
    }
    setShareModalResult(res);
  };

  const requestDeleteTests = (ids: number[], onConfirmed?: () => void) => {
    setPendingConfirm({
      title: 'Delete Test History',
      message:
        ids.length === 1
          ? 'Delete this test result?'
          : `Delete ${ids.length} selected items?`,
      confirmLabel: 'Delete',
      action: () => {
        const bridge = getNativeBridge();
        if (bridge?.deleteHistory) {
          const idSet = new Set(ids);
          const timestamps = testHistory
            .filter((item) => idSet.has(item.id))
            .map((item) => item.timestamp);
          bridge.deleteHistory(JSON.stringify(timestamps));
          setTestHistory((prev) => prev.filter((item) => !idSet.has(item.id)));
        } else {
          deleteTestHistoryByIds(ids);
          setTestHistory(getTestHistory());
        }
        onConfirmed?.();
        setPendingConfirm(null);
        showToast('History deleted', 'success');
      },
    });
  };

  const requestDeleteDataUsage = (dates: string[], onConfirmed?: () => void) => {
    setPendingConfirm({
      title: 'Delete Data Usage',
      message:
        dates.length === 1
          ? 'Delete this data usage entry?'
          : `Delete ${dates.length} selected usage entries?`,
      confirmLabel: 'Delete',
      action: () => {
        const bridge = getNativeBridge();
        if (bridge?.deleteDataUsageHistory) {
          bridge.deleteDataUsageHistory(JSON.stringify(dates));
          const dateSet = new Set(dates);
          setDataUsage((prev) => prev.filter((row) => !dateSet.has(row.date)));
          if (deleteSyncTimerRef.current) window.clearTimeout(deleteSyncTimerRef.current);
          // Delay Room DB reload slightly so async native deletion finishes before re-reading
          deleteSyncTimerRef.current = window.setTimeout(() => {
            bridge.getDataUsage?.();
            bridge.getDataUsageHistory?.(180);
          }, 600);
        } else {
          deleteDataUsageByDates(dates);
          syncUsageState();
        }
        onConfirmed?.();
        setPendingConfirm(null);
        showToast('Data usage deleted', 'success');
      },
    });
  };

  const requestResetAll = () => {
    setPendingConfirm({
      title: 'Reset All Data & History',
      message:
        'Are you sure you want to permanently delete all data usage and test history? This cannot be undone.',
      confirmLabel: 'Reset All',
      action: () => {
        const bridge = getNativeBridge();
        if (bridge?.clearAllHistory) {
          bridge.clearAllHistory();
        } else {
          clearAllData();
          showToast('All history cleared', 'success');
        }
        setTestHistory([]);
        setDataUsage([]);
        setTodayUsage(getTodayDataUsage());
        setLastResult(null);
        setGraphPoints([]);
        setProgress(null);
        setStage('idle');
        setTestError(null);
        if (!bridge) {
          const est = estimateLiveBrowserMetrics();
          setLiveSpeed({
            downloadSpeed: est.downloadKbps,
            uploadSpeed: est.uploadKbps,
            ping: est.pingMs,
            unit: 'kbps',
          });
        }
        setPendingConfirm(null);
      },
    });
  };

  return (
    <>
      {showOnboarding && (
        <OnboardingOverlay
          nativeNotification={nativeMode ? nativeNotifPerm : undefined}
          onComplete={handleCompleteOnboarding}
          onSkip={handleSkipOnboarding}
        />
      )}

      <NetworkBackground networkType={networkInfo.connectionType} />
      <OfflineBanner />

      {settings.overlayEnabled && !nativeMode && (
        <SpeedOverlayPill
          liveSpeed={liveSpeed}
          displayUnit={settings.unitPreference}
        />
      )}

      <div className="shell">
        {/* Desktop Sidebar */}
        <aside className="sidebar" aria-label="Sidebar Navigation">
          <div className="sidebar-brand">
            <BrandMark />
            <span>NetSpeed</span>
          </div>

          <nav className="sidebar-nav">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`sidebar-link${activePanel === item.id ? ' active' : ''}`}
                onClick={() => switchPanel(item.id)}
              >
                <Icon3DBadge accent={NAV_ACCENTS[item.id]} size="xs" active={activePanel === item.id}>
                  <NavIcon panel={item.id} />
                </Icon3DBadge>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-footer">
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={() => handleToggleSetting('darkMode')}
              aria-label={`Switch to ${settings.darkMode ? 'light' : 'dark'} mode`}
            >
              <span className="tt-left">
                {settings.darkMode ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="5" />
                    <line x1="12" y1="1" x2="12" y2="3" />
                    <line x1="12" y1="21" x2="12" y2="23" />
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                    <line x1="1" y1="12" x2="3" y2="12" />
                    <line x1="21" y1="12" x2="23" y2="12" />
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                )}
                <span>{settings.darkMode ? 'Light Mode' : 'Dark Mode'}</span>
              </span>
            </button>
          </div>
        </aside>

        {/* Main Column */}
        <div className="shell-main">
          <header className="topbar">
            <div className="topbar-brand-mobile">
              <BrandMark />
              <span>NetSpeed</span>
            </div>

            <h1 className="topbar-title-desktop">{PANEL_TITLES[activePanel]}</h1>

            <div className="topbar-actions">
              <PWAInstallButton
                variant="compact"
                onInstalled={() => showToast('NetSpeed Meter installed', 'success')}
              />
              <button
                type="button"
                className="btn-ghost-icon"
                aria-label="Refresh network data"
                onClick={() => {
                  void refreshAllData(true);
                  showToast('Network info refreshed', 'success');
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
                <span className="btn-ghost-label">Refresh</span>
              </button>

              {activePanel !== 'panelTest' && activePanel !== 'panelHome' && (
                <button
                  type="button"
                  className="btn-topbar-cta"
                  onClick={() => switchPanel('panelTest')}
                >
                  Run Test
                </button>
              )}
            </div>
          </header>

          <main className="workspace">
            <div key={activePanel} className="panel-inner">
              {activePanel === 'panelHome' && (
                <HomePanel
                  liveSpeed={liveSpeed}
                  displayUnit={settings.unitPreference}
                  networkInfo={networkInfo}
                  todayUsage={todayUsage}
                  dailyDataLimitBytes={settings.dailyDataLimitBytes}
                  dailyDataScope={settings.dailyDataScope}
                  recentTests={testHistory}
                  stage={stage}
                  isTesting={isTesting}
                  progress={progress}
                  lastResult={lastResult}
                  testError={testError}
                  onStartTest={handleStartTest}
                  onCancelTest={handleCancelTest}
                  onShareResult={handleShareResult}
                  onOpenDetails={() => setShowResultModal(true)}
                  onViewHistory={() => switchPanel('panelHistory', 'areaTest')}
                />
              )}

              {activePanel === 'panelTest' && (
                <TestPanel
                  selectedServerId={settings.selectedServerId}
                  onSelectServer={handleSelectServer}
                  displayUnit={settings.unitPreference}
                  dataSaver={settings.dataSaver}
                  stage={stage}
                  isRunning={isTesting}
                  progress={progress}
                  graphPoints={graphPoints}
                  result={lastResult}
                  errorMsg={testError}
                  onStartTest={handleStartTest}
                  onCancelTest={handleCancelTest}
                  onShareResult={handleShareResult}
                />
              )}

              {activePanel === 'panelHistory' && (
                <HistoryPanel
                  testHistory={testHistory}
                  dataUsage={dataUsage}
                  todayUsage={todayUsage}
                  dailyDataLimitBytes={settings.dailyDataLimitBytes}
                  dailyDataScope={settings.dailyDataScope}
                  displayUnit={settings.unitPreference}
                  initialView={historyInitialView}
                  onRequestDeleteTests={requestDeleteTests}
                  onRequestDeleteDataUsage={requestDeleteDataUsage}
                  onExportCSV={handleExportCSV}
                  onRunTest={() => switchPanel('panelTest')}
                />
              )}

              {activePanel === 'panelSettings' && (
                <SettingsPanel
                  settings={settings}
                  onToggleSetting={handleToggleSetting}
                  onUnitChange={handleUnitChange}
                  onDataLimitChange={handleDataLimitChange}
                  onDataLimitScopeChange={handleDataLimitScopeChange}
                  onTrackingStartDateChange={handleTrackingStartDateChange}
                  onExportCSV={handleExportCSV}
                  onExportJSON={handleExportJSON}
                  onImportJSON={handleImportJSON}
                  onRestartMonitor={handleRestartMonitor}
                  onRequestResetAll={requestResetAll}
                  onInstalled={() => showToast('NetSpeed Meter installed', 'success')}
                />
              )}
            </div>
          </main>

          {/* Mobile Bottom Tab Bar */}
          <nav className="bottom-nav" aria-label="Primary Navigation">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`bottom-nav-btn${activePanel === item.id ? ' active' : ''}`}
                onClick={() => switchPanel(item.id)}
              >
                <Icon3DBadge accent={NAV_ACCENTS[item.id]} size="xs" active={activePanel === item.id}>
                  <NavIcon panel={item.id} />
                </Icon3DBadge>
                <span>{item.shortLabel}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <Toast toast={toast} />

      <TestResultModal
        open={showResultModal}
        result={lastResult}
        displayUnit={settings.unitPreference}
        onBack={() => setShowResultModal(false)}
        onRunAgain={() => {
          setShowResultModal(false);
          handleStartTest();
        }}
        onShareCard={handleShareResult}
      />

      <ShareCardModal
        open={shareModalResult !== null}
        result={shareModalResult}
        displayUnit={settings.unitPreference}
        onClose={() => {
          setShareModalResult(null);
          if (returnToResultRef.current) {
            returnToResultRef.current = false;
            setShowResultModal(true);
          }
        }}
        onNotify={showToast}
      />

      <ConfirmModal
        open={pendingConfirm !== null}
        title={pendingConfirm?.title || ''}
        message={pendingConfirm?.message || ''}
        confirmLabel={pendingConfirm?.confirmLabel}
        onConfirm={() => pendingConfirm?.action()}
        onCancel={() => setPendingConfirm(null)}
      />
    </>
  );
}

export default App;
