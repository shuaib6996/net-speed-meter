import {
  AppSettings,
  DataUsageEntity,
  SpeedTestHistoryEntity,
} from '../types/models';
import {
  loadSettings,
  mergeDataUsage,
  mergeTestHistory,
  saveSettings,
} from './storage';
import { shareNativeFile } from './androidBridge';
import { getTodayKey } from '../utils/formatters';

export interface NetSpeedBackupPayload {
  app: 'NetSpeed Meter';
  version: 1;
  exportedAt: string;
  settings: AppSettings;
  testHistory: SpeedTestHistoryEntity[];
  dataUsage: DataUsageEntity[];
}

function triggerDownload(textContent: string, mimeType: string, filename: string): void {
  if (shareNativeFile(filename, textContent, mimeType, false)) {
    return;
  }
  const blob = new Blob([textContent], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvEscape(value: string | number | boolean | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTestHistoryCSV(history: SpeedTestHistoryEntity[]): void {
  const headers = [
    'Date',
    'Time',
    'Download (Mbps)',
    'Upload (Mbps)',
    'Ping (ms)',
    'Jitter (ms)',
    'Packet Loss (%)',
    'Stability (%)',
    'Provider',
    'Connection',
    'Server',
    'Simulated',
  ];

  const rows = history.map((item) => {
    const dt = new Date(item.timestamp);
    return [
      getTodayKey(dt),
      dt.toTimeString().slice(0, 8),
      item.downloadResult.toFixed(2),
      item.uploadResult.toFixed(2),
      Math.round(item.pingScore),
      (item.jitter || 0).toFixed(1),
      (item.packetLoss || 0).toFixed(1),
      Math.round((item.stabilityIndex || 0) * 100),
      item.ispName || 'Unknown',
      item.connectionType || 'Unknown',
      item.serverLocation || 'Unknown',
      item.isSimulated ? 'Yes' : 'No',
    ]
      .map(csvEscape)
      .join(',');
  });

  const csv = [headers.join(','), ...rows].join('\n');
  const stamp = getTodayKey();
  triggerDownload(csv, 'text/csv;charset=utf-8;', `netspeed-history-${stamp}.csv`);
}

export function exportBackupJSON(
  settings: AppSettings,
  testHistory: SpeedTestHistoryEntity[],
  dataUsage: DataUsageEntity[]
): void {
  const payload: NetSpeedBackupPayload = {
    app: 'NetSpeed Meter',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    testHistory,
    dataUsage,
  };
  const jsonText = JSON.stringify(payload, null, 2);
  const stamp = getTodayKey();
  triggerDownload(jsonText, 'application/json;charset=utf-8;', `netspeed-backup-${stamp}.json`);
}

export interface ImportSummary {
  testsAdded: number;
  usageDaysMerged: number;
  testHistory: SpeedTestHistoryEntity[];
  dataUsage: DataUsageEntity[];
  settings: AppSettings;
}

function isValidTestRow(row: unknown): row is SpeedTestHistoryEntity {
  if (!row || typeof row !== 'object') return false;
  const r = row as Record<string, unknown>;
  return (
    typeof r.timestamp === 'number' &&
    Number.isFinite(r.timestamp) &&
    r.timestamp > 0 &&
    typeof r.downloadResult === 'number' &&
    Number.isFinite(r.downloadResult) &&
    r.downloadResult >= 0 &&
    typeof r.uploadResult === 'number' &&
    Number.isFinite(r.uploadResult) &&
    r.uploadResult >= 0 &&
    typeof r.pingScore === 'number' &&
    Number.isFinite(r.pingScore) &&
    r.pingScore >= 0
  );
}

function isValidUsageRow(row: unknown): row is DataUsageEntity {
  if (!row || typeof row !== 'object') return false;
  const r = row as Record<string, unknown>;
  return typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date);
}

export function importBackupJSON(rawText: string): ImportSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file format is invalid.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'NetSpeed Meter' || obj.version !== 1) {
    throw new Error('This file is not a valid NetSpeed Meter backup.');
  }

  const rawTests = Array.isArray(obj.testHistory) ? obj.testHistory.filter(isValidTestRow) : [];
  const rawUsage = Array.isArray(obj.dataUsage) ? obj.dataUsage.filter(isValidUsageRow) : [];

  const testResult = mergeTestHistory(rawTests);
  const usageResult = mergeDataUsage(rawUsage);

  let nextSettings = loadSettings();
  if (obj.settings && typeof obj.settings === 'object') {
    const incoming = obj.settings as Partial<AppSettings>;
    nextSettings = {
      ...nextSettings,
      unitPreference:
        incoming.unitPreference === 'kbps' ||
        incoming.unitPreference === 'Mbps' ||
        incoming.unitPreference === 'MB/s'
          ? incoming.unitPreference
          : nextSettings.unitPreference,
      dailyDataLimitBytes:
        typeof incoming.dailyDataLimitBytes === 'number' &&
        Number.isFinite(incoming.dailyDataLimitBytes) &&
        incoming.dailyDataLimitBytes >= 0
          ? incoming.dailyDataLimitBytes
          : nextSettings.dailyDataLimitBytes,
      dailyDataScope:
        incoming.dailyDataScope === 'mobile' || incoming.dailyDataScope === 'total'
          ? incoming.dailyDataScope
          : nextSettings.dailyDataScope,
      selectedServerId:
        typeof incoming.selectedServerId === 'string' &&
        ['cloudflare', 'quick', 'throughput', 'latency'].includes(incoming.selectedServerId)
          ? incoming.selectedServerId
          : nextSettings.selectedServerId,
      dataSaver:
        typeof incoming.dataSaver === 'boolean' ? incoming.dataSaver : nextSettings.dataSaver,
      trackingStartDate:
        typeof incoming.trackingStartDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(incoming.trackingStartDate)
          ? incoming.trackingStartDate
          : nextSettings.trackingStartDate,
    };
  }

  // Ensure imported older history rows are immediately visible instead of hidden by a new device's today date
  if (rawUsage.length > 0) {
    const earliestImported = rawUsage
      .map((u) => String(u.date))
      .sort((a, b) => a.localeCompare(b))[0];
    if (
      earliestImported &&
      (!nextSettings.trackingStartDate || earliestImported < nextSettings.trackingStartDate)
    ) {
      nextSettings = { ...nextSettings, trackingStartDate: earliestImported };
    }
  }
  saveSettings(nextSettings);

  return {
    testsAdded: testResult.added,
    usageDaysMerged: usageResult.mergedDays,
    testHistory: testResult.all,
    dataUsage: usageResult.all,
    settings: nextSettings,
  };
}
