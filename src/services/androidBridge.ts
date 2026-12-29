import { AppSettings, DataLimitScope, DataUsageEntity, SpeedUnit } from '../types/models';
import { getTodayKey } from '../utils/formatters';

export interface NativeAndroidBridge {
  startSpeedTest?: () => void;
  cancelSpeedTest?: () => void;
  selectServer?: (serverId: string) => boolean;
  getCurrentSpeed?: () => string;
  toggleOverlay?: (enable: boolean) => void;
  toggleService?: (enable: boolean) => void;
  restartMonitorService?: () => void;
  getDataUsage?: () => string;
  getHistory?: () => string;
  getDataUsageHistory?: (days: number) => void;
  deleteHistory?: (timestampsJson: string) => void;
  deleteDataUsageHistory?: (datesJson: string) => void;
  clearAllHistory?: () => void;
  saveSettings?: (key: string, value: string) => void;
  loadSettings?: (key: string) => string;
  getNetworkInfo?: () => void;
  shareResult?: (jsonResult: string) => void;
  shareFile?: (
    filename: string,
    contentOrBase64: string,
    mimeType: string,
    isBase64: boolean
  ) => void;
  checkPermissionStatus?: () => void;
  requestNotificationPermission?: () => void;
  completeOnboarding?: () => void;
}

export interface NativePermissionStatus {
  onboardingComplete: boolean;
  notification?: { needed: boolean; granted: boolean };
  usageStats?: { needed: boolean; granted: boolean };
}

declare global {
  interface Window {
    AndroidBridge?: NativeAndroidBridge;
    Android?: NativeAndroidBridge;
    backendReady?: () => void;
    onSpeedUpdate?: (speedJson: unknown) => void;
    onDataUsageUpdate?: (usageJson: unknown) => void;
    onDataUsageResult?: (usageJson: unknown) => void;
    onDataUsageHistory?: (historyJson: unknown) => void;
    onHistoryResult?: (historyJson: unknown) => void;
    onNetworkInfo?: (infoJson: unknown) => void;
    onOverlayStateChanged?: (enabled: boolean) => void;
    onHistoryCleared?: () => void;
    onMonitorRestarted?: () => void;
    onDataUsageDeleted?: () => void;
    onSpeedTestProgress?: (progressJson: unknown) => void;
    onSpeedTestResult?: (resultJson: unknown) => void;
    onSpeedTestCancelled?: () => void;
    onPermissionStatus?: (statusJson: unknown) => void;
    onPermissionResult?: (type: string, granted: boolean) => void;
    onOnboardingComplete?: () => void;
  }
}

export function getNativeBridge(): NativeAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  return window.AndroidBridge || window.Android || null;
}

/**
 * The Android APK exposes two separate JS interfaces:
 *  - window.AndroidBridge (data, speed, settings, history, overlay, shareFile)
 *  - window.Android (LegacyJsInterface: requestNotificationPermission, checkPermissionStatus, completeOnboarding)
 * Always check both objects for the specific method so one never shadows the other.
 */
function findBridgeWithMethod<K extends keyof NativeAndroidBridge>(
  method: K
): NativeAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  if (window.Android && typeof window.Android[method] === 'function') {
    return window.Android;
  }
  if (window.AndroidBridge && typeof window.AndroidBridge[method] === 'function') {
    return window.AndroidBridge;
  }
  return null;
}

export function callCheckPermissionStatus(): boolean {
  const bridge = findBridgeWithMethod('checkPermissionStatus');
  if (!bridge?.checkPermissionStatus) return false;
  try {
    bridge.checkPermissionStatus();
    return true;
  } catch {
    return false;
  }
}

export function callRequestNotificationPermission(): boolean {
  const bridge = findBridgeWithMethod('requestNotificationPermission');
  if (!bridge?.requestNotificationPermission) return false;
  try {
    bridge.requestNotificationPermission();
    return true;
  } catch {
    return false;
  }
}

export function callCompleteOnboarding(): boolean {
  const bridge = findBridgeWithMethod('completeOnboarding');
  if (!bridge?.completeOnboarding) return false;
  try {
    bridge.completeOnboarding();
    return true;
  } catch {
    return false;
  }
}

export function isNativeAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.AndroidBridge || window.Android);
}

export function parseBridgePayload<T>(payload: unknown): T | null {
  if (payload == null) return null;
  if (typeof payload === 'string') {
    try {
      return JSON.parse(payload) as T;
    } catch {
      return null;
    }
  }
  return payload as T;
}

export function normalizeSpeedUnit(unit: string | undefined | null): SpeedUnit {
  const lower = String(unit || '').trim().toLowerCase();
  if (lower === 'mbps') return 'Mbps';
  if (lower === 'mb/s') return 'MB/s';
  return 'kbps';
}

export function loadNativeSettings(fallback: AppSettings): AppSettings {
  const bridge = getNativeBridge();
  if (!bridge?.loadSettings) return fallback;

  const readBool = (key: string, current: boolean): boolean => {
    const raw = bridge.loadSettings?.(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return current;
  };

  const unitRaw = bridge.loadSettings('unitPreference');
  const limitRaw = bridge.loadSettings('dailyDataLimitBytes');
  const parsedLimit = limitRaw !== undefined && limitRaw !== '' ? Number(limitRaw) : NaN;
  const scopeRaw = bridge.loadSettings('dailyDataScope');
  const serverRaw = bridge.loadSettings('selectedServerId');
  const startRaw = bridge.loadSettings('trackingStartDate');

  return {
    ...fallback,
    serviceEnabled: readBool('serviceEnabled', fallback.serviceEnabled),
    overlayEnabled: readBool('overlayEnabled', fallback.overlayEnabled),
    autoStart: readBool('autoStart', fallback.autoStart),
    darkMode: readBool('darkMode', fallback.darkMode),
    dataSaver: readBool('dataSaver', fallback.dataSaver),
    unitPreference: unitRaw ? normalizeSpeedUnit(unitRaw) : fallback.unitPreference,
    dailyDataLimitBytes:
      Number.isFinite(parsedLimit) && parsedLimit >= 0
        ? parsedLimit
        : fallback.dailyDataLimitBytes,
    dailyDataScope:
      scopeRaw === 'mobile' || scopeRaw === 'total'
        ? (scopeRaw as DataLimitScope)
        : fallback.dailyDataScope,
    selectedServerId: serverRaw ? String(serverRaw) : fallback.selectedServerId,
    trackingStartDate:
      startRaw && /^\d{4}-\d{2}-\d{2}$/.test(startRaw)
        ? startRaw
        : fallback.trackingStartDate,
  };
}

export function convertNativeUsageMbToBytes(raw: {
  mobileData?: number;
  wifiData?: number;
  totalData?: number;
  date?: string;
}): DataUsageEntity {
  const mbToBytes = 1024 * 1024;
  const mobileBytes = Math.max(0, Math.round((Number(raw.mobileData) || 0) * mbToBytes));
  const wifiBytes = Math.max(0, Math.round((Number(raw.wifiData) || 0) * mbToBytes));
  const totalBytes = Math.max(0, Math.round((Number(raw.totalData) || 0) * mbToBytes));
  return {
    date: raw.date && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : getTodayKey(),
    mobileData: mobileBytes,
    wifiData: wifiBytes,
    totalData: Math.max(totalBytes, mobileBytes + wifiBytes),
  };
}

export function sanitizeNativeUsageHistory(rows: unknown[]): DataUsageEntity[] {
  const out: DataUsageEntity[] = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const date = typeof r.date === 'string' ? r.date.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const mobileData = Math.max(0, Number(r.mobileData) || 0);
    const wifiData = Math.max(0, Number(r.wifiData) || 0);
    const totalRaw = Math.max(0, Number(r.totalData) || 0);
    out.push({
      date,
      mobileData,
      wifiData,
      totalData: Math.max(totalRaw, mobileData + wifiData),
    });
  }
  return out;
}

export function shareNativeFile(
  filename: string,
  contentOrBase64: string,
  mimeType: string,
  isBase64: boolean
): boolean {
  const bridge = getNativeBridge();
  if (!bridge?.shareFile) return false;
  bridge.shareFile(filename, contentOrBase64, mimeType, isBase64);
  return true;
}
