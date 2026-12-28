import { AppSettings, DataUsageEntity, SpeedUnit } from '../types/models';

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

export function isNativeAndroid(): boolean {
  return getNativeBridge() !== null;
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

  return {
    ...fallback,
    serviceEnabled: readBool('serviceEnabled', fallback.serviceEnabled),
    overlayEnabled: readBool('overlayEnabled', fallback.overlayEnabled),
    autoStart: readBool('autoStart', fallback.autoStart),
    darkMode: readBool('darkMode', fallback.darkMode),
    dataSaver: readBool('dataSaver', fallback.dataSaver),
    unitPreference: unitRaw ? normalizeSpeedUnit(unitRaw) : fallback.unitPreference,
  };
}

export function convertNativeUsageMbToBytes(raw: {
  mobileData?: number;
  wifiData?: number;
  totalData?: number;
  date?: string;
}): DataUsageEntity {
  const mbToBytes = 1024 * 1024;
  const mobileBytes = Math.max(0, Math.round((raw.mobileData || 0) * mbToBytes));
  const wifiBytes = Math.max(0, Math.round((raw.wifiData || 0) * mbToBytes));
  return {
    date: raw.date || new Date().toISOString().slice(0, 10),
    mobileData: mobileBytes,
    wifiData: wifiBytes,
    totalData: mobileBytes + wifiBytes,
  };
}

export function shareNativeFile(
  filename: string,
  contentOrBase64: string,
  mimeType: string,
  isBase64: boolean
): boolean {
  const bridge = window.AndroidBridge;
  if (!bridge?.shareFile) return false;
  bridge.shareFile(filename, contentOrBase64, mimeType, isBase64);
  return true;
}
