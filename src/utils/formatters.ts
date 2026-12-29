import {
  DataUsageEntity,
  DataUsageTab,
  DataUsageViewRow,
  SpeedGrade,
  SpeedUnit,
} from '../types/models';

export function twoDigit(num: number): string {
  return num < 10 ? '0' + num : String(num);
}

export function getTodayKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${twoDigit(date.getMonth() + 1)}-${twoDigit(date.getDate())}`;
}

export function parseDateOnly(dateStr: string): Date {
  const parts = String(dateStr || '').split('-');
  if (parts.length >= 3) {
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }
  return new Date(dateStr);
}

export function getWeekKey(dateStr: string): string {
  const d = parseDateOnly(dateStr);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return `${d.getFullYear()}-${twoDigit(d.getMonth() + 1)}-${twoDigit(d.getDate())}`;
}

// Consistent SI decimal network speed math: 1000 bps = 1 kbps, 1000 kbps = 1 Mbps, 8000 kbps = 1 MB/s
export function formatSpeedAuto(kbps: number): { value: string; unit: string } {
  if (kbps < 1) return { value: Math.round(kbps * 1000).toString(), unit: 'bps' };
  if (kbps < 1000) return { value: Math.round(kbps).toString(), unit: 'kbps' };
  return { value: (kbps / 1000).toFixed(1), unit: 'Mbps' };
}

export function convertToKbps(speed: number, unit: SpeedUnit): number {
  const lower = unit.toLowerCase();
  if (lower === 'mbps') return speed * 1000;
  if (lower === 'mb/s') return speed * 8000;
  return speed;
}

export function formatSpeedWithUnit(kbps: number, unit: SpeedUnit): { value: string; unit: string } {
  if (kbps <= 0) return { value: '--', unit: '' };
  if (unit === 'Mbps') return { value: (kbps / 1000).toFixed(1), unit: 'Mbps' };
  if (unit === 'MB/s') return { value: (kbps / 8000).toFixed(2), unit: 'MB/s' };
  return formatSpeedAuto(kbps);
}

export function formatDataSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

export function formatDateRelative(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  if (diff < -60000) return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDataLabel(dateStr: string, tab: DataUsageTab): string {
  if (!dateStr) return '--';
  const d = parseDateOnly(dateStr);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (tab === 'daily') {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${days[d.getDay()]} ${d.getDate()}`;
  }
  if (tab === 'weekly') {
    const end = new Date(d);
    end.setDate(end.getDate() + 6);
    return `${months[d.getMonth()]} ${d.getDate()} - ${months[end.getMonth()]} ${end.getDate()}`;
  }
  return `${months[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Compact, unique X-axis label for the data usage bar chart so multiple weeks
 * or months don't collapse to the same month string.
 */
export function formatDataChartLabel(dateStr: string, tab: DataUsageTab): string {
  if (!dateStr) return '--';
  const d = parseDateOnly(dateStr);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (tab === 'daily') {
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }
  if (tab === 'weekly') {
    return `W ${d.getMonth() + 1}/${d.getDate()}`;
  }
  const yr = String(d.getFullYear()).slice(-2);
  return `${months[d.getMonth()]} '${yr}`;
}

export function getGrade(dl: number, ping: number, jitter: number, loss: number): SpeedGrade {
  if (dl >= 100 && ping < 20 && jitter < 5 && loss < 0.5) {
    return { label: 'Excellent', bg: 'rgba(0,223,193,0.15)', color: '#00dfc1' };
  }
  if (dl >= 50 && ping < 50 && jitter < 15 && loss < 2) {
    return { label: 'Good', bg: 'rgba(0,223,193,0.1)', color: '#00dfc1' };
  }
  if (dl >= 20 && ping < 100 && jitter < 30 && loss < 5) {
    return { label: 'Fair', bg: 'rgba(255,180,0,0.15)', color: '#ffb400' };
  }
  return { label: 'Poor', bg: 'rgba(255,107,107,0.15)', color: '#ff6b6b' };
}

export function buildDataUsageView(history: DataUsageEntity[], tab: DataUsageTab): DataUsageViewRow[] {
  const rows = [...(history || [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );

  if (tab === 'daily') {
    return rows.slice(0, 7).map((item) => {
      const mobile = Math.max(0, item.mobileData || 0);
      const wifi = Math.max(0, item.wifiData || 0);
      return {
        id: item.date,
        date: item.date,
        dates: [item.date],
        mobileData: mobile,
        wifiData: wifi,
        totalData: Math.max(item.totalData || 0, mobile + wifi),
      };
    });
  }

  const grouped: Record<string, DataUsageViewRow> = {};
  for (const item of rows) {
    if (!item.date) continue;
    const key = tab === 'weekly' ? getWeekKey(item.date) : item.date.slice(0, 7);
    // Anchor weekly rows on Monday (key) and monthly rows on the 1st so range labels are always accurate
    const anchorDate = tab === 'weekly' ? key : `${key}-01`;
    if (!grouped[key]) {
      grouped[key] = {
        id: key,
        date: anchorDate,
        dates: [],
        mobileData: 0,
        wifiData: 0,
        totalData: 0,
      };
    }
    grouped[key].dates.push(item.date);
    grouped[key].mobileData += item.mobileData || 0;
    grouped[key].wifiData += item.wifiData || 0;
  }

  return Object.values(grouped)
    .map((entry) => ({
      ...entry,
      totalData: entry.mobileData + entry.wifiData,
    }))
    .sort((a, b) => String(b.id).localeCompare(String(a.id)));
}

export function getCurrentDataSummary(data: DataUsageViewRow[], tab: DataUsageTab): {
  mobileData: number;
  wifiData: number;
  periodLabel: string;
  hasCurrentData: boolean;
} {
  const periodLabel =
    tab === 'daily' ? 'Today' : tab === 'weekly' ? 'This Week' : 'This Month';
  if (!data || data.length === 0) {
    return { mobileData: 0, wifiData: 0, periodLabel, hasCurrentData: false };
  }
  const today = getTodayKey();
  const currentId =
    tab === 'daily' ? today : tab === 'weekly' ? getWeekKey(today) : today.slice(0, 7);
  const found = data.find((d) => d.id === currentId || d.date === currentId);
  if (!found) {
    return { mobileData: 0, wifiData: 0, periodLabel, hasCurrentData: false };
  }
  return {
    mobileData: found.mobileData,
    wifiData: found.wifiData,
    periodLabel,
    hasCurrentData: true,
  };
}
