import { NetworkInfo, SpeedTestServer } from '../types/models';

/**
 * Distinct measurement profiles backed by CORS-enabled Cloudflare speed endpoints.
 * Each profile supplies real pingUrl, downloadUrl, uploadUrl, and sample counts
 * that speedTestEngine actually honors.
 */
export const DEFAULT_SERVERS: SpeedTestServer[] = [
  {
    id: 'cloudflare',
    name: 'Standard',
    location: 'Cloudflare Edge',
    downloadUrl: 'https://speed.cloudflare.com/__down',
    uploadUrl: 'https://speed.cloudflare.com/__up',
    pingUrl: 'https://speed.cloudflare.com/__down?bytes=0',
    pingSamples: 10,
    downloadSizes: [1_000_000, 2_500_000, 5_000_000, 5_000_000],
    uploadSizes: [500_000, 1_000_000, 2_000_000],
  },
  {
    id: 'quick',
    name: 'Quick',
    location: 'Cloudflare Edge',
    downloadUrl: 'https://speed.cloudflare.com/__down',
    uploadUrl: 'https://speed.cloudflare.com/__up',
    pingUrl: 'https://speed.cloudflare.com/__down?bytes=0',
    pingSamples: 6,
    downloadSizes: [500_000, 1_500_000],
    uploadSizes: [250_000, 500_000],
  },
  {
    id: 'throughput',
    name: 'Deep Test',
    location: 'Cloudflare Edge',
    downloadUrl: 'https://speed.cloudflare.com/__down',
    uploadUrl: 'https://speed.cloudflare.com/__up',
    pingUrl: 'https://speed.cloudflare.com/__down?bytes=0',
    pingSamples: 14,
    downloadSizes: [1_000_000, 3_000_000, 8_000_000, 10_000_000],
    uploadSizes: [500_000, 1_500_000, 3_000_000],
  },
  {
    id: 'latency',
    name: 'Latency Focus',
    location: 'Cloudflare Edge',
    downloadUrl: 'https://speed.cloudflare.com/__down',
    uploadUrl: 'https://speed.cloudflare.com/__up',
    pingUrl: 'https://speed.cloudflare.com/__down?bytes=0',
    pingSamples: 20,
    downloadSizes: [1_000_000, 2_000_000],
    uploadSizes: [500_000, 1_000_000],
  },
];

interface BrowserNetworkConnection {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
}

function getBrowserConnection(): BrowserNetworkConnection | null {
  const nav = navigator as Navigator & {
    connection?: BrowserNetworkConnection;
    mozConnection?: BrowserNetworkConnection;
    webkitConnection?: BrowserNetworkConnection;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection || null;
}

export function detectConnectionType(): string {
  if (!navigator.onLine) return 'Offline';
  const conn = getBrowserConnection();
  if (!conn) return 'Unknown';
  if (conn.type === 'ethernet') return 'Ethernet';
  if (conn.type === 'cellular') {
    if (conn.effectiveType === '4g') return '4G LTE';
    if (conn.effectiveType === '3g') return '3G';
    return 'Mobile Data';
  }
  if (conn.type === 'wifi') return 'WiFi';
  if (conn.effectiveType === '4g') return '4G / Broadband';
  if (conn.effectiveType === '3g') return '3G';
  if (conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g') return 'Mobile Data';
  return 'Unknown';
}

export function detectSignalStrength(): string {
  if (!navigator.onLine) return 'None';
  const conn = getBrowserConnection();
  if (!conn) return 'Unknown';
  const rtt = conn.rtt ?? 0;
  const dl = conn.downlink ?? 0;
  if (dl <= 0 && rtt <= 0) return 'Unknown';
  if (dl >= 10 || (rtt > 0 && rtt <= 50)) return 'Excellent';
  if (dl >= 5 || (rtt > 0 && rtt <= 100)) return 'Good';
  if (dl >= 1.5 || (rtt > 0 && rtt <= 250)) return 'Fair';
  return 'Weak';
}

export function estimateLiveBrowserMetrics(): {
  downloadKbps: number;
  uploadKbps: number;
  pingMs: number;
} {
  if (!navigator.onLine) {
    return { downloadKbps: 0, uploadKbps: 0, pingMs: 0 };
  }
  const conn = getBrowserConnection();
  if (conn && typeof conn.downlink === 'number' && conn.downlink > 0) {
    // SI decimal conversion: 1 Mbps = 1000 kbps
    const downloadKbps = conn.downlink * 1000;
    const uploadKbps = downloadKbps * 0.35;
    const pingMs = typeof conn.rtt === 'number' && conn.rtt > 0 ? Math.round(conn.rtt) : 0;
    return { downloadKbps, uploadKbps, pingMs };
  }
  return { downloadKbps: 0, uploadKbps: 0, pingMs: 0 };
}

const GEO_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedGeo: {
  ispName: string;
  serverLocation: string;
  externalIp?: string;
  fetchedAt: number;
} | null = null;

let inFlightGeo: Promise<NetworkInfo> | null = null;

export function invalidateGeoCache(): void {
  cachedGeo = null;
}

export async function fetchNetworkInfo(forceRefresh: boolean = false): Promise<NetworkInfo> {
  const connectionType = detectConnectionType();
  const signalStrength = detectSignalStrength();

  if (
    !forceRefresh &&
    cachedGeo &&
    Date.now() - cachedGeo.fetchedAt < GEO_CACHE_TTL_MS
  ) {
    return {
      connectionType,
      signalStrength,
      ispName: cachedGeo.ispName,
      serverLocation: cachedGeo.serverLocation,
      externalIp: cachedGeo.externalIp,
    };
  }

  if (!forceRefresh && inFlightGeo) {
    const res = await inFlightGeo;
    return { ...res, connectionType: detectConnectionType(), signalStrength: detectSignalStrength() };
  }

  const runFetch = async (): Promise<NetworkInfo> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch('https://ipapi.co/json/', {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        const city = data.city || '';
        const country = data.country_name || data.country || '';
        const location = [city, country].filter(Boolean).join(', ') || 'Global';
        cachedGeo = {
          ispName: data.org || data.asn || 'Local ISP',
          serverLocation: location,
          externalIp: data.ip,
          fetchedAt: Date.now(),
        };
        return {
          connectionType: detectConnectionType(),
          signalStrength: detectSignalStrength(),
          ispName: cachedGeo.ispName,
          serverLocation: cachedGeo.serverLocation,
          externalIp: cachedGeo.externalIp,
        };
      }
    } catch {
      // Graceful fallback when blocked or offline
    } finally {
      window.clearTimeout(timeoutId);
    }

    return {
      connectionType: detectConnectionType(),
      signalStrength: detectSignalStrength(),
      ispName: 'Local Network',
      serverLocation: 'Global CDN',
    };
  };

  inFlightGeo = runFetch();
  try {
    return await inFlightGeo;
  } finally {
    inFlightGeo = null;
  }
}
