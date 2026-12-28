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
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [isMonitoringActive, setIsMonitoringActive] = useState<boolean>(() => {
    const initial = loadSettings();
    return initial.serviceEnabled && initial.autoStart;
  });
  const [activePanel, setActivePanel] = useState<PanelId>('panelHome');
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !loadSettings().onboardingComplete);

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
  const [dataUsage, setDataUsage] = useState<DataUsageEntity[]>(() => getDataUsageHistory(180));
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
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    activePanelRef.current = activePanel;
  }, [activePanel]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.darkMode ? 'dark' : 'light');
  }, [settings.darkMode]);

  const refreshAllData = useCallback(async (forceGeoRefresh: boolean = false) => {
    const info = await fetchNetworkInfo(forceGeoRefresh);
    setNetworkInfo(info);
    setTodayUsage(getTodayDataUsage());
    setTestHistory(getTestHistory());
    setDataUsage(getDataUsageHistory(180));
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
    void fetchNetworkInfo().then(setNetworkInfo);
  }, []);

  useEffect(() => {
    if (!settings.serviceEnabled || !isMonitoringActive) return;
    const poll = () => {
      const connType = detectConnectionType();
      const sig = detectSignalStrength();
      setNetworkInfo((prev) => ({ ...prev, connectionType: connType, signalStrength: sig }));

      if (!isTesting) {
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
  }, [settings.serviceEnabled, isMonitoringActive, isTesting]);

  const switchPanel = (panel: PanelId) => {
    setActivePanel(panel);
    if (panel === 'panelHome') {
      setTodayUsage(getTodayDataUsage());
      setTestHistory(getTestHistory());
    } else if (panel === 'panelHistory') {
      setTestHistory(getTestHistory());
      setDataUsage(getDataUsageHistory(180));
    }
  };

  const handleToggleSetting = (key: keyof AppSettings) => {
    const nextVal = !settings[key];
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
  };

  const handleDataLimitChange = (bytes: number) => {
    const next = updateSetting('dailyDataLimitBytes', bytes);
    setSettings(next);
    showToast(bytes > 0 ? 'Daily data limit updated' : 'Daily data limit turned off', 'success');
  };

  const handleDataLimitScopeChange = (scope: DataLimitScope) => {
    const next = updateSetting('dailyDataScope', scope);
    setSettings(next);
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
      setDataUsage(summary.dataUsage);
      setTodayUsage(getTodayDataUsage());
      setSettings(summary.settings);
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
  };

  const handleRestartMonitor = () => {
    const next = updateSetting('serviceEnabled', true);
    setSettings(next);
    setIsMonitoringActive(true);
    void refreshAllData(true);
    showToast('Monitor restarted', 'success');
  };

  const handleCompleteOnboarding = () => {
    const next = updateSetting('onboardingComplete', true);
    setSettings(next);
    setShowOnboarding(false);
    void refreshAllData(true);
  };

  const handleSkipOnboarding = () => {
    setShowOnboarding(false);
  };

  const syncUsageState = () => {
    setDataUsage(getDataUsageHistory(180));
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

  const requestDeleteTests = (ids: number[]) => {
    setPendingConfirm({
      title: 'Delete Test History',
      message:
        ids.length === 1
          ? 'Delete this test result?'
          : `Delete ${ids.length} selected items?`,
      confirmLabel: 'Delete',
      action: () => {
        deleteTestHistoryByIds(ids);
        setTestHistory(getTestHistory());
        setPendingConfirm(null);
        showToast('History deleted', 'success');
      },
    });
  };

  const requestDeleteDataUsage = (dates: string[]) => {
    setPendingConfirm({
      title: 'Delete Data Usage',
      message:
        dates.length === 1
          ? 'Delete this data usage entry?'
          : `Delete ${dates.length} selected usage entries?`,
      confirmLabel: 'Delete',
      action: () => {
        deleteDataUsageByDates(dates);
        syncUsageState();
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
        clearAllData();
        setTestHistory([]);
        setDataUsage([]);
        setTodayUsage(getTodayDataUsage());
        setLastResult(null);
        setGraphPoints([]);
        setProgress(null);
        setStage('idle');
        setTestError(null);
        const est = estimateLiveBrowserMetrics();
        setLiveSpeed({
          downloadSpeed: est.downloadKbps,
          uploadSpeed: est.uploadKbps,
          ping: est.pingMs,
          unit: 'kbps',
        });
        setPendingConfirm(null);
        showToast('All history cleared', 'success');
      },
    });
  };

  return (
    <>
      {showOnboarding && (
        <OnboardingOverlay
          onComplete={handleCompleteOnboarding}
          onSkip={handleSkipOnboarding}
        />
      )}

      <NetworkBackground networkType={networkInfo.connectionType} />
      <OfflineBanner />

      {settings.overlayEnabled && (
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
                  onViewHistory={() => switchPanel('panelHistory')}
                />
              )}

              {activePanel === 'panelTest' && (
                <TestPanel
                  selectedServerId={settings.selectedServerId}
                  onSelectServer={handleSelectServer}
                  displayUnit={settings.unitPreference}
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
