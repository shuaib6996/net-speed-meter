// Exact TypeScript equivalents of the Room Database entities & JS bridge payloads

export type PanelId = 'panelHome' | 'panelTest' | 'panelHistory' | 'panelSettings';
export type HistoryView = 'dataUsage' | 'areaTest';
export type DataUsageTab = 'daily' | 'weekly' | 'monthly';
export type SpeedUnit = 'kbps' | 'Mbps' | 'MB/s';
export type TestStage = 'idle' | 'ping' | 'download' | 'upload' | 'complete';

export interface SpeedLogEntity {
  id: number;
  timestamp: number;
  downloadSpeed: number;
  uploadSpeed: number;
  ping: number;
}

export interface DataUsageEntity {
  date: string; // YYYY-MM-DD
  mobileData: number; // bytes
  wifiData: number; // bytes
  totalData: number; // bytes
}

export interface SpeedTestHistoryEntity {
  id: number;
  timestamp: number;
  downloadResult: number; // Mbps
  uploadResult: number; // Mbps
  pingScore: number; // ms
  jitter: number; // ms
  packetLoss: number; // %
  stabilityIndex: number; // 0..1
  ispName: string;
  connectionType: string;
  serverLocation: string;
  isSimulated?: boolean;
}

export interface LiveSpeedState {
  downloadSpeed: number;
  uploadSpeed: number;
  ping: number;
  unit: SpeedUnit;
}

export interface NetworkInfo {
  connectionType: string;
  signalStrength: string;
  ispName: string;
  serverLocation: string;
  externalIp?: string;
}

export interface SpeedTestServer {
  id: string;
  name: string;
  location: string;
  downloadUrl: string;
  uploadUrl: string;
  pingUrl: string;
  pingSamples?: number;
  downloadSizes?: number[];
  uploadSizes?: number[];
}

export interface SpeedTestProgress {
  stage: 'ping' | 'download' | 'upload';
  progress: number; // 0..1
  pingMs?: number;
  currentSpeed?: number; // Mbps
}

export interface SpeedTestResult {
  downloadResult: number;
  uploadResult: number;
  pingScore: number;
  jitter: number;
  packetLoss: number;
  stabilityIndex: number;
  ispName: string;
  connectionType: string;
  serverLocation: string;
  timestamp?: number;
  isSimulated?: boolean;
  partialNote?: string;
  error?: string;
}

export type DataLimitScope = 'mobile' | 'total';

export interface AppSettings {
  serviceEnabled: boolean;
  overlayEnabled: boolean;
  autoStart: boolean;
  darkMode: boolean;
  dataSaver: boolean;
  unitPreference: SpeedUnit;
  selectedServerId: string;
  onboardingComplete: boolean;
  dailyDataLimitBytes: number; // 0 = disabled
  dailyDataScope: DataLimitScope;
  trackingStartDate: string; // YYYY-MM-DD (hides usage recorded before this date)
}

export interface DataUsageViewRow {
  id: string;
  date: string;
  dates: string[];
  mobileData: number;
  wifiData: number;
  totalData: number;
}

export interface SpeedGrade {
  label: 'Excellent' | 'Good' | 'Fair' | 'Poor';
  bg: string;
  color: string;
}

export interface ToastMessage {
  id: number;
  text: string;
  type?: 'success' | 'error' | 'info';
}
