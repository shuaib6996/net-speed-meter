import {
  AppSettings,
  DataUsageEntity,
  SpeedLogEntity,
  SpeedTestHistoryEntity,
} from '../types/models';
import { getTodayKey } from '../utils/formatters';

const KEYS = {
  SPEED_LOG: 'netspeed_speed_log',
  DATA_USAGE: 'netspeed_data_usage',
  TEST_HISTORY: 'netspeed_test_history',
  SETTINGS: 'netspeed_settings',
  LEGACY_DELETED_HISTORY: 'netspeed_deleted_history_timestamps',
  LEGACY_DELETED_DATA_USAGE: 'netspeed_deleted_data_usage_dates',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  serviceEnabled: true,
  overlayEnabled: false,
  autoStart: false,
  darkMode: true,
  dataSaver: false,
  unitPreference: 'kbps',
  selectedServerId: 'cloudflare',
  onboardingComplete: false,
  dailyDataLimitBytes: 0,
  dailyDataScope: 'mobile',
  trackingStartDate: '',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSettings(): AppSettings {
  const saved = readJson<Partial<AppSettings>>(KEYS.SETTINGS, {});
  const merged: AppSettings = { ...DEFAULT_SETTINGS, ...saved };
  if (!merged.trackingStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(merged.trackingStartDate)) {
    merged.trackingStartDate = getTodayKey();
    writeJson(KEYS.SETTINGS, merged);
  }
  return merged;
}

export function filterUsageSinceDate(
  rows: DataUsageEntity[],
  startDate: string
): DataUsageEntity[] {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return rows;
  return rows.filter((row) => String(row.date || '') >= startDate);
}

export function saveSettings(settings: AppSettings): void {
  writeJson(KEYS.SETTINGS, settings);
}

export function updateSetting<K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K]
): AppSettings {
  const next = { ...loadSettings(), [key]: value };
  saveSettings(next);
  return next;
}

// ── Speed Test History (keyed by unique numeric id, no unbounded tombstones) ──

export function getTestHistory(): SpeedTestHistoryEntity[] {
  return readJson<SpeedTestHistoryEntity[]>(KEYS.TEST_HISTORY, []).sort(
    (a, b) => b.timestamp - a.timestamp
  );
}

export function addTestHistory(entry: Omit<SpeedTestHistoryEntity, 'id'>): SpeedTestHistoryEntity {
  const existing = readJson<SpeedTestHistoryEntity[]>(KEYS.TEST_HISTORY, []);
  const nextId =
    existing.length > 0 ? Math.max(...existing.map((e) => Number(e.id) || 0)) + 1 : 1;
  const saved: SpeedTestHistoryEntity = { ...entry, id: nextId };
  writeJson(KEYS.TEST_HISTORY, [saved, ...existing].slice(0, 200));
  return saved;
}

export function deleteTestHistoryByIds(ids: number[]): void {
  const idSet = new Set(ids);
  const remaining = readJson<SpeedTestHistoryEntity[]>(KEYS.TEST_HISTORY, []).filter(
    (row) => !idSet.has(row.id)
  );
  writeJson(KEYS.TEST_HISTORY, remaining);
}

// ── Data Usage ──

export function getDataUsageHistory(
  days: number = 180,
  startDate?: string
): DataUsageEntity[] {
  const effectiveStart =
    startDate !== undefined ? startDate : loadSettings().trackingStartDate;
  const rows = readJson<DataUsageEntity[]>(KEYS.DATA_USAGE, [])
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const filtered = filterUsageSinceDate(rows, effectiveStart);
  return filtered.slice(0, days);
}

export function getTodayDataUsage(): DataUsageEntity {
  const today = getTodayKey();
  const rows = readJson<DataUsageEntity[]>(KEYS.DATA_USAGE, []);
  const match = rows.find((r) => r.date === today);
  if (!match) {
    return {
      date: today,
      mobileData: 0,
      wifiData: 0,
      totalData: 0,
    };
  }
  const mobileData = Math.max(0, Number(match.mobileData) || 0);
  const wifiData = Math.max(0, Number(match.wifiData) || 0);
  const totalRaw = Math.max(0, Number(match.totalData) || 0);
  return {
    date: today,
    mobileData,
    wifiData,
    totalData: Math.max(totalRaw, mobileData + wifiData),
  };
}

export function recordDataUsageBytes(bytes: number, connectionType: string): DataUsageEntity {
  if (!bytes || bytes <= 0) return getTodayDataUsage();
  const today = getTodayKey();
  const rows = readJson<DataUsageEntity[]>(KEYS.DATA_USAGE, []);

  const isMobile = /mobile|cellular|5g|4g|lte|3g|2g/i.test(connectionType);
  const idx = rows.findIndex((r) => r.date === today);
  const delta = Math.round(bytes);

  let updated: DataUsageEntity;
  if (idx >= 0) {
    updated = {
      ...rows[idx],
      mobileData: rows[idx].mobileData + (isMobile ? delta : 0),
      wifiData: rows[idx].wifiData + (isMobile ? 0 : delta),
      totalData: rows[idx].totalData + delta,
    };
    rows[idx] = updated;
  } else {
    updated = {
      date: today,
      mobileData: isMobile ? delta : 0,
      wifiData: isMobile ? 0 : delta,
      totalData: delta,
    };
    rows.unshift(updated);
  }

  writeJson(KEYS.DATA_USAGE, rows);
  return updated;
}

export function deleteDataUsageByDates(dates: string[]): void {
  const dateSet = new Set(dates.map(String));
  const remaining = readJson<DataUsageEntity[]>(KEYS.DATA_USAGE, []).filter(
    (row) => !dateSet.has(String(row.date))
  );
  writeJson(KEYS.DATA_USAGE, remaining);
}

// ── Speed Log ──

export function appendSpeedLog(entry: Omit<SpeedLogEntity, 'id'>): void {
  const existing = readJson<SpeedLogEntity[]>(KEYS.SPEED_LOG, []);
  const nextId =
    existing.length > 0 ? Math.max(...existing.map((e) => Number(e.id) || 0)) + 1 : 1;
  writeJson(KEYS.SPEED_LOG, [{ ...entry, id: nextId }, ...existing].slice(0, 500));
}

export function getLatestSpeedLog(): SpeedLogEntity | null {
  const rows = readJson<SpeedLogEntity[]>(KEYS.SPEED_LOG, []);
  return rows.length > 0 ? rows[0] : null;
}

export function mergeTestHistory(
  incoming: SpeedTestHistoryEntity[]
): { added: number; all: SpeedTestHistoryEntity[] } {
  const existing = readJson<SpeedTestHistoryEntity[]>(KEYS.TEST_HISTORY, []);
  const seenKeys = new Set(
    existing.map((r) => `${r.timestamp}|${r.downloadResult}|${r.uploadResult}|${r.pingScore}`)
  );
  let maxId = existing.length > 0 ? Math.max(...existing.map((r) => Number(r.id) || 0)) : 0;
  const toAdd: SpeedTestHistoryEntity[] = [];

  for (const item of incoming) {
    const key = `${item.timestamp}|${item.downloadResult}|${item.uploadResult}|${item.pingScore}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    maxId += 1;
    toAdd.push({ ...item, id: maxId });
  }

  const merged = [...toAdd, ...existing]
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 200);
  writeJson(KEYS.TEST_HISTORY, merged);
  return { added: toAdd.length, all: merged };
}

export function mergeDataUsage(
  incoming: DataUsageEntity[]
): { mergedDays: number; all: DataUsageEntity[] } {
  const existing = readJson<DataUsageEntity[]>(KEYS.DATA_USAGE, []);
  const byDate = new Map<string, DataUsageEntity>();

  for (const row of existing) {
    byDate.set(String(row.date), row);
  }

  let mergedDays = 0;
  for (const row of incoming) {
    const dateKey = String(row.date);
    const prev = byDate.get(dateKey);
    if (!prev) {
      const mobile = Math.max(0, Number(row.mobileData) || 0);
      const wifi = Math.max(0, Number(row.wifiData) || 0);
      const totalRaw = Math.max(0, Number(row.totalData) || 0);
      byDate.set(dateKey, {
        date: dateKey,
        mobileData: mobile,
        wifiData: wifi,
        totalData: Math.max(totalRaw, mobile + wifi),
      });
      mergedDays += 1;
    } else {
      // Keep the larger recorded total per date to avoid double-counting re-imported backups
      const mobile = Math.max(prev.mobileData, Math.max(0, Number(row.mobileData) || 0));
      const wifi = Math.max(prev.wifiData, Math.max(0, Number(row.wifiData) || 0));
      const total = Math.max(prev.totalData, mobile + wifi);
      if (mobile !== prev.mobileData || wifi !== prev.wifiData || total !== prev.totalData) {
        mergedDays += 1;
      }
      byDate.set(dateKey, { date: dateKey, mobileData: mobile, wifiData: wifi, totalData: total });
    }
  }

  const merged = Array.from(byDate.values()).sort((a, b) =>
    String(b.date).localeCompare(String(a.date))
  );
  writeJson(KEYS.DATA_USAGE, merged);
  return { mergedDays, all: merged };
}

// ── Danger Zone Reset ──

export function clearAllData(): void {
  localStorage.removeItem(KEYS.SPEED_LOG);
  localStorage.removeItem(KEYS.DATA_USAGE);
  localStorage.removeItem(KEYS.TEST_HISTORY);
  localStorage.removeItem(KEYS.LEGACY_DELETED_HISTORY);
  localStorage.removeItem(KEYS.LEGACY_DELETED_DATA_USAGE);
}
