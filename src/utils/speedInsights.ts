import { DataLimitScope, DataUsageEntity } from '../types/models';

export type ReadinessLevel = 'great' | 'good' | 'fair' | 'poor';

export interface ActivityReadiness {
  id: 'streaming' | 'calls' | 'gaming' | 'downloads';
  title: string;
  status: string;
  detail: string;
  level: ReadinessLevel;
}

export const FILE_SIZE_PRESETS_MB = [500, 1000, 5000, 10000] as const;

export const DAILY_LIMIT_PRESETS = [
  { label: 'Off', bytes: 0 },
  { label: '500 MB', bytes: 500 * 1024 * 1024 },
  { label: '1 GB', bytes: 1024 * 1024 * 1024 },
  { label: '1.5 GB', bytes: 1.5 * 1024 * 1024 * 1024 },
  { label: '2 GB', bytes: 2 * 1024 * 1024 * 1024 },
  { label: '5 GB', bytes: 5 * 1024 * 1024 * 1024 },
] as const;

/**
 * Evaluates real-world everyday activities strictly from measured speed, latency, jitter, and loss.
 */
export function evaluateReadiness(
  downloadMbps: number,
  uploadMbps: number,
  pingMs: number,
  jitterMs: number = 0,
  packetLoss: number = 0
): ActivityReadiness[] {
  const dl = Math.max(0, downloadMbps || 0);
  const ul = Math.max(0, uploadMbps || 0);
  const ping = Math.max(0, pingMs || 0);
  const jitter = Math.max(0, jitterMs || 0);
  const loss = Math.max(0, packetLoss || 0);

  // 1. Streaming
  let streaming: ActivityReadiness;
  if (dl >= 35) {
    streaming = {
      id: 'streaming',
      title: '4K Streaming',
      status: 'Smooth 4K',
      detail: 'Ready for Ultra HD on multiple screens',
      level: 'great',
    };
  } else if (dl >= 15) {
    streaming = {
      id: 'streaming',
      title: '4K Streaming',
      status: 'HD Ready',
      detail: 'Smooth 1080p HD; 4K may buffer occasionally',
      level: 'good',
    };
  } else if (dl >= 5) {
    streaming = {
      id: 'streaming',
      title: '4K Streaming',
      status: '720p–1080p',
      detail: 'Best for single-screen HD streaming',
      level: 'fair',
    };
  } else {
    streaming = {
      id: 'streaming',
      title: '4K Streaming',
      status: 'Limited',
      detail: 'Expect buffering on HD video',
      level: 'poor',
    };
  }

  // 2. Video Calls
  let calls: ActivityReadiness;
  if (ul <= 0) {
    calls = {
      id: 'calls',
      title: 'Video Calls',
      status: 'Upload N/A',
      detail: dl >= 10 && ping < 100 ? 'Receiving video should work well' : 'Re-run test for upload check',
      level: dl >= 10 && ping < 100 ? 'fair' : 'poor',
    };
  } else if (dl >= 10 && ul >= 5 && ping <= 65 && loss <= 1) {
    calls = {
      id: 'calls',
      title: 'Video Calls',
      status: 'Crystal Clear',
      detail: 'Great for HD Meet, Zoom & WhatsApp calls',
      level: 'great',
    };
  } else if (dl >= 4 && ul >= 2 && ping <= 120 && loss <= 3) {
    calls = {
      id: 'calls',
      title: 'Video Calls',
      status: 'Good HD',
      detail: 'Handles normal calls smoothly',
      level: 'good',
    };
  } else if (dl >= 1.5 && ul >= 1) {
    calls = {
      id: 'calls',
      title: 'Video Calls',
      status: 'Standard',
      detail: 'Audio is fine; video may drop quality',
      level: 'fair',
    };
  } else {
    calls = {
      id: 'calls',
      title: 'Video Calls',
      status: 'Unstable',
      detail: 'High chance of freezing or call drops',
      level: 'poor',
    };
  }

  // 3. Online Gaming
  let gaming: ActivityReadiness;
  if (ping > 0 && ping <= 35 && jitter <= 12 && loss <= 0.5) {
    gaming = {
      id: 'gaming',
      title: 'Online Gaming',
      status: 'Low Latency',
      detail: 'Competitive response with stable ping',
      level: 'great',
    };
  } else if (ping > 0 && ping <= 70 && jitter <= 25 && loss <= 2) {
    gaming = {
      id: 'gaming',
      title: 'Online Gaming',
      status: 'Playable',
      detail: 'Good for casual and team matches',
      level: 'good',
    };
  } else if (ping > 0 && ping <= 120 && loss <= 4) {
    gaming = {
      id: 'gaming',
      title: 'Online Gaming',
      status: 'Some Lag',
      detail: 'Noticeable delay in fast multiplayer games',
      level: 'fair',
    };
  } else {
    gaming = {
      id: 'gaming',
      title: 'Online Gaming',
      status: 'High Lag',
      detail: ping <= 0 ? 'Latency not measured' : 'High ping or packet loss detected',
      level: 'poor',
    };
  }

  // 4. Large Downloads
  const eta1Gb = formatDownloadEta(1000, dl);
  let downloads: ActivityReadiness;
  if (dl >= 80) {
    downloads = {
      id: 'downloads',
      title: 'Large Downloads',
      status: 'Very Fast',
      detail: `1 GB file ≈ ${eta1Gb}`,
      level: 'great',
    };
  } else if (dl >= 25) {
    downloads = {
      id: 'downloads',
      title: 'Large Downloads',
      status: 'Fast',
      detail: `1 GB file ≈ ${eta1Gb}`,
      level: 'good',
    };
  } else if (dl >= 8) {
    downloads = {
      id: 'downloads',
      title: 'Large Downloads',
      status: 'Moderate',
      detail: `1 GB file ≈ ${eta1Gb}`,
      level: 'fair',
    };
  } else {
    downloads = {
      id: 'downloads',
      title: 'Large Downloads',
      status: dl > 0 ? 'Slow' : 'No Data',
      detail: dl > 0 ? `1 GB file ≈ ${eta1Gb}` : 'Run a speed test to calculate',
      level: 'poor',
    };
  }

  return [streaming, calls, gaming, downloads];
}

/**
 * Formats estimated download time using SI decimal math (1 MB = 8 megabits).
 * Returns "--" safely when speed is 0 or invalid.
 */
export function formatDownloadEta(fileSizeMB: number, downloadMbps: number): string {
  if (!Number.isFinite(downloadMbps) || downloadMbps <= 0 || fileSizeMB <= 0) {
    return '--';
  }
  const seconds = (fileSizeMB * 8) / downloadMbps;
  if (!Number.isFinite(seconds) || seconds <= 0) return '--';

  if (seconds < 60) {
    return `${Math.max(1, Math.round(seconds))}s`;
  }
  const totalSec = Math.round(seconds);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (hours > 99) {
    return '> 99h';
  }
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export interface DailyLimitStatus {
  enabled: boolean;
  usedBytes: number;
  limitBytes: number;
  pct: number;
  level: 'ok' | 'warning' | 'exceeded';
  statusText: string;
  scopeLabel: string;
}

export function getDailyDataLimitStatus(
  todayUsage: DataUsageEntity,
  limitBytes: number,
  scope: DataLimitScope
): DailyLimitStatus {
  const scopeLabel = scope === 'mobile' ? 'Mobile Data' : 'Total Data';
  const usedBytes =
    scope === 'mobile' ? Math.max(0, todayUsage.mobileData || 0) : Math.max(0, todayUsage.totalData || 0);

  if (!limitBytes || limitBytes <= 0) {
    return {
      enabled: false,
      usedBytes,
      limitBytes: 0,
      pct: 0,
      level: 'ok',
      statusText: 'Off',
      scopeLabel,
    };
  }

  const rawPct = (usedBytes / limitBytes) * 100;
  const pct = Math.min(Math.max(rawPct, 0), 100);

  let level: DailyLimitStatus['level'] = 'ok';
  let statusText = 'On Track';
  if (rawPct >= 100) {
    level = 'exceeded';
    statusText = 'Limit Reached';
  } else if (rawPct >= 80) {
    level = 'warning';
    statusText = 'Near Limit';
  }

  return {
    enabled: true,
    usedBytes,
    limitBytes,
    pct,
    level,
    statusText,
    scopeLabel,
  };
}
