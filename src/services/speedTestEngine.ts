import { SpeedTestProgress, SpeedTestResult, SpeedTestServer } from '../types/models';
import { DEFAULT_SERVERS, detectConnectionType, fetchNetworkInfo } from './networkInfo';
import { recordDataUsageBytes } from './storage';

interface RunTestCallbacks {
  onProgress: (progress: SpeedTestProgress) => void;
  onResult: (result: SpeedTestResult) => void;
  onCancelled: () => void;
}

function calcStats(samples: number[]): { mean: number; jitter: number; stability: number } {
  if (samples.length === 0) return { mean: 0, jitter: 0, stability: 0 };
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance =
    samples.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / samples.length;
  const jitter = Math.sqrt(variance);
  const stability = mean > 0 ? Math.max(0, Math.min(1, 1 - jitter / (mean * 1.5))) : 0;
  return { mean, jitter, stability };
}

function appendQuery(baseUrl: string, params: Record<string, string | number>): string {
  const sep = baseUrl.includes('?') ? '&' : '?';
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${baseUrl}${sep}${qs}`;
}

function createIncompressiblePayload(size: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(size);
  const bytes = new Uint8Array(buffer);
  // Deterministic fast xorshift32 fill avoids proxy zero-compression skewing upload speed
  let state = 0x6d2b79f5;
  for (let i = 0; i < size; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[i] = state & 0xff;
  }
  return bytes;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = window.setTimeout(resolve, ms);
    const onAbort = () => {
      window.clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function uploadWithProgress(
  url: string,
  payload: Uint8Array<ArrayBuffer>,
  signal: AbortSignal,
  onLoaded: (loadedBytes: number, elapsedSec: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const xhr = new XMLHttpRequest();
    const start = performance.now();
    let lastReport = start;

    const cleanup = () => {
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      xhr.abort();
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', url, true);
    xhr.upload.onprogress = (ev) => {
      const now = performance.now();
      const elapsedSec = (now - start) / 1000;
      if (elapsedSec > 0.06 && now - lastReport > 80) {
        lastReport = now;
        onLoaded(ev.loaded, elapsedSec);
      }
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Upload endpoint returned HTTP ${xhr.status}`));
      }
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('Upload network error'));
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new Error('Upload timed out'));
    };
    xhr.timeout = 20000;
    xhr.send(payload);
  });
}

/**
 * Measures real ping latency (with cold warmup dropped), download throughput
 * (weighted totalBytes / totalTime), and streaming upload throughput using
 * the selected profile's configured endpoints. Always records partial bytes
 * transferred to data usage even on cancel or partial failure.
 */
export async function runSpeedTest(
  serverId: string,
  dataSaver: boolean,
  signal: AbortSignal,
  callbacks: RunTestCallbacks
): Promise<void> {
  const server: SpeedTestServer =
    DEFAULT_SERVERS.find((s) => s.id === serverId) || DEFAULT_SERVERS[0];

  if (!navigator.onLine) {
    callbacks.onResult({
      downloadResult: 0,
      uploadResult: 0,
      pingScore: 0,
      jitter: 0,
      packetLoss: 100,
      stabilityIndex: 0,
      ispName: 'Offline',
      connectionType: 'Offline',
      serverLocation: server.location,
      timestamp: Date.now(),
      error: 'You appear to be offline. Please check your internet connection.',
    });
    return;
  }

  const netInfoPromise = fetchNetworkInfo();
  let totalBytesTransferred = 0;
  let bytesCommitted = false;

  const commitUsage = async (connectionTypeFallback?: string) => {
    if (bytesCommitted || totalBytesTransferred <= 0) return;
    bytesCommitted = true;
    try {
      const info = connectionTypeFallback ? null : await netInfoPromise;
      recordDataUsageBytes(
        totalBytesTransferred,
        connectionTypeFallback || info?.connectionType || 'Unknown'
      );
    } catch {
      recordDataUsageBytes(totalBytesTransferred, connectionTypeFallback || 'Unknown');
    }
  };

  try {
    // ── STAGE 1: WARMUP + PING & JITTER ──
    const basePingCount = server.pingSamples ?? 10;
    const totalPings = dataSaver ? Math.max(4, Math.round(basePingCount * 0.6)) : basePingCount;

    // Warmup request absorbs cold DNS/TLS handshake so ping & jitter aren't skewed
    try {
      const warmupRes = await fetch(appendQuery(server.pingUrl, { t: `${Date.now()}-warmup` }), {
        method: 'GET',
        cache: 'no-store',
        signal,
      });
      if (!warmupRes.ok) {
        throw new Error('Ping endpoint unavailable');
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError' || signal.aborted) {
        callbacks.onCancelled();
        return;
      }
      // Endpoints unreachable/CORS-blocked: fall back clearly labeled as simulated
      await runSimulatedSpeedTest(server, signal, netInfoPromise, callbacks);
      return;
    }

    const pingSamples: number[] = [];
    let failedPings = 0;

    for (let i = 0; i < totalPings; i++) {
      if (signal.aborted) {
        callbacks.onCancelled();
        return;
      }
      const start = performance.now();
      try {
        const res = await fetch(appendQuery(server.pingUrl, { t: `${Date.now()}-${i}` }), {
          method: 'GET',
          cache: 'no-store',
          signal,
        });
        if (!res.ok) throw new Error('Ping failed');
        const elapsed = performance.now() - start;
        pingSamples.push(elapsed);
        callbacks.onProgress({
          stage: 'ping',
          progress: (i + 1) / totalPings,
          pingMs: Math.round(elapsed),
        });
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError' || signal.aborted) {
          callbacks.onCancelled();
          return;
        }
        failedPings++;
      }
      if (i < totalPings - 1) {
        await sleep(80, signal);
      }
    }

    if (pingSamples.length === 0) {
      await runSimulatedSpeedTest(server, signal, netInfoPromise, callbacks);
      return;
    }

    const pingStats = calcStats(pingSamples);
    const packetLoss = (failedPings / totalPings) * 100;
    const pingScore = Math.max(1, Math.round(pingStats.mean));
    const jitter = Number(pingStats.jitter.toFixed(1));

    // ── STAGE 2: DOWNLOAD (weighted throughput) ──
    const dlSizes = dataSaver
      ? [500_000, 1_000_000, 2_000_000]
      : server.downloadSizes ?? [1_000_000, 2_500_000, 5_000_000, 5_000_000];

    const dlSpeedSnapshots: number[] = [];
    let measuredDlBytes = 0;
    let measuredDlSec = 0;

    for (let i = 0; i < dlSizes.length; i++) {
      if (signal.aborted) {
        await commitUsage(detectConnectionType());
        callbacks.onCancelled();
        return;
      }
      const targetBytes = dlSizes[i];
      const reqStart = performance.now();
      const res = await fetch(
        appendQuery(server.downloadUrl, { bytes: targetBytes, t: `${Date.now()}-${i}` }),
        { cache: 'no-store', signal }
      );
      if (!res.ok) throw new Error('Download endpoint returned error');

      let received = 0;
      if (res.body) {
        const reader = res.body.getReader();
        let lastReport = performance.now();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          totalBytesTransferred += value.byteLength;
          const now = performance.now();
          const sec = (now - reqStart) / 1000;
          if (sec > 0.08 && now - lastReport > 90) {
            lastReport = now;
            const mbps = (received * 8) / sec / 1_000_000;
            dlSpeedSnapshots.push(mbps);
            callbacks.onProgress({
              stage: 'download',
              progress: Math.min(1, (i + received / targetBytes) / dlSizes.length),
              currentSpeed: mbps,
            });
          }
        }
      } else {
        const buf = await res.arrayBuffer();
        received = buf.byteLength;
        totalBytesTransferred += received;
      }

      const elapsedSec = Math.max(0.05, (performance.now() - reqStart) / 1000);
      const chunkMbps = (received * 8) / elapsedSec / 1_000_000;
      dlSpeedSnapshots.push(chunkMbps);

      // Skip first warmup chunk when computing weighted sustained download speed
      if (i > 0 || dlSizes.length === 1) {
        measuredDlBytes += received;
        measuredDlSec += elapsedSec;
      }

      callbacks.onProgress({
        stage: 'download',
        progress: (i + 1) / dlSizes.length,
        currentSpeed: chunkMbps,
      });
    }

    const dlStats = calcStats(dlSpeedSnapshots.length > 3 ? dlSpeedSnapshots.slice(1) : dlSpeedSnapshots);
    const weightedDlMbps =
      measuredDlSec > 0 ? (measuredDlBytes * 8) / measuredDlSec / 1_000_000 : dlStats.mean;
    const downloadResult = Math.max(0.01, Number(weightedDlMbps.toFixed(2)));

    // ── STAGE 3: UPLOAD (streaming progress, incompressible payload) ──
    const ulSizes = dataSaver
      ? [250_000, 500_000]
      : server.uploadSizes ?? [500_000, 1_000_000, 2_000_000];

    let measuredUlBytes = 0;
    let measuredUlSec = 0;
    let partialNote: string | undefined;

    for (let i = 0; i < ulSizes.length; i++) {
      if (signal.aborted) {
        await commitUsage(detectConnectionType());
        callbacks.onCancelled();
        return;
      }
      const size = ulSizes[i];
      const payload = createIncompressiblePayload(size);
      const ulStart = performance.now();
      let lastLoaded = 0;

      try {
        await uploadWithProgress(
          appendQuery(server.uploadUrl, { t: `${Date.now()}-${i}` }),
          payload,
          signal,
          (loaded, elapsedSec) => {
            const delta = Math.max(0, loaded - lastLoaded);
            lastLoaded = loaded;
            totalBytesTransferred += delta;
            const mbps = (loaded * 8) / elapsedSec / 1_000_000;
            callbacks.onProgress({
              stage: 'upload',
              progress: Math.min(1, (i + loaded / size) / ulSizes.length),
              currentSpeed: mbps,
            });
          }
        );
        const remaining = Math.max(0, size - lastLoaded);
        totalBytesTransferred += remaining;
        const elapsedSec = Math.max(0.05, (performance.now() - ulStart) / 1000);
        measuredUlBytes += size;
        measuredUlSec += elapsedSec;
        const chunkMbps = (size * 8) / elapsedSec / 1_000_000;
        callbacks.onProgress({
          stage: 'upload',
          progress: (i + 1) / ulSizes.length,
          currentSpeed: chunkMbps,
        });
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError' || signal.aborted) {
          await commitUsage(detectConnectionType());
          callbacks.onCancelled();
          return;
        }
        // Preserve real ping & download measurements instead of discarding them for fake simulation
        partialNote = 'Upload test blocked by network — showing real ping & download results.';
        break;
      }
    }

    const uploadResult =
      measuredUlSec > 0
        ? Math.max(0.01, Number(((measuredUlBytes * 8) / measuredUlSec / 1_000_000).toFixed(2)))
        : 0;

    const netInfo = await netInfoPromise;
    await commitUsage(netInfo.connectionType);

    callbacks.onResult({
      downloadResult,
      uploadResult,
      pingScore,
      jitter,
      packetLoss: Number(packetLoss.toFixed(1)),
      stabilityIndex: Number(dlStats.stability.toFixed(2)),
      ispName: netInfo.ispName,
      connectionType: netInfo.connectionType,
      serverLocation:
        server.id === 'cloudflare'
          ? netInfo.serverLocation
          : `${server.name} · ${netInfo.serverLocation}`,
      timestamp: Date.now(),
      isSimulated: false,
      partialNote,
    });
  } catch (err) {
    if ((err as DOMException)?.name === 'AbortError' || signal.aborted) {
      await commitUsage(detectConnectionType());
      callbacks.onCancelled();
      return;
    }
    // If real bytes were already downloaded after ping succeeded, show an honest error instead of fake simulated metrics
    if (totalBytesTransferred > 0) {
      const netInfo = await netInfoPromise;
      await commitUsage(netInfo.connectionType);
      callbacks.onResult({
        downloadResult: 0,
        uploadResult: 0,
        pingScore: 0,
        jitter: 0,
        packetLoss: 100,
        stabilityIndex: 0,
        ispName: netInfo.ispName,
        connectionType: netInfo.connectionType,
        serverLocation: server.location,
        timestamp: Date.now(),
        error: 'Speed test was interrupted by a network error. Please try again.',
      });
      return;
    }
    // Only fall back to simulation if real endpoints couldn't start at all; clearly mark simulated
    await runSimulatedSpeedTest(server, signal, netInfoPromise, callbacks);
  } finally {
    // Guarantees partial bytes transferred are logged even on unexpected error
    await commitUsage();
  }
}

async function runSimulatedSpeedTest(
  server: SpeedTestServer,
  signal: AbortSignal,
  netInfoPromise: Promise<{ ispName: string; connectionType: string; serverLocation: string }>,
  callbacks: RunTestCallbacks
): Promise<void> {
  const stages: Array<{
    stage: 'ping' | 'download' | 'upload';
    duration: number;
    sample: () => number;
  }> = [
    { stage: 'ping', duration: 1500, sample: () => 15 + Math.random() * 28 },
    { stage: 'download', duration: 3600, sample: () => 38 + Math.random() * 72 },
    { stage: 'upload', duration: 2800, sample: () => 10 + Math.random() * 28 },
  ];

  const pingSamples: number[] = [];
  const dlSamples: number[] = [];
  const ulSamples: number[] = [];

  try {
    for (const s of stages) {
      const start = performance.now();
      while (true) {
        if (signal.aborted) {
          callbacks.onCancelled();
          return;
        }
        const elapsed = performance.now() - start;
        const progress = Math.min(elapsed / s.duration, 1);
        const val = s.sample();
        if (s.stage === 'ping') {
          pingSamples.push(val);
          callbacks.onProgress({ stage: 'ping', progress, pingMs: Math.round(val) });
        } else if (s.stage === 'download') {
          dlSamples.push(val);
          callbacks.onProgress({ stage: 'download', progress, currentSpeed: val });
        } else {
          ulSamples.push(val);
          callbacks.onProgress({ stage: 'upload', progress, currentSpeed: val });
        }
        if (progress >= 1) break;
        await sleep(140, signal);
      }
    }

    const pingStats = calcStats(pingSamples);
    const dlStats = calcStats(dlSamples);
    const ulStats = calcStats(ulSamples);
    const netInfo = await netInfoPromise;

    callbacks.onResult({
      downloadResult: Number(dlStats.mean.toFixed(1)),
      uploadResult: Number(ulStats.mean.toFixed(1)),
      pingScore: Math.max(1, Math.round(pingStats.mean)),
      jitter: Number(pingStats.jitter.toFixed(1)),
      packetLoss: Number((Math.random() * 1.2).toFixed(1)),
      stabilityIndex: Number(dlStats.stability.toFixed(2)),
      ispName: 'Simulated Network',
      connectionType: netInfo.connectionType,
      serverLocation: `${server.name} (Simulated)`,
      timestamp: Date.now(),
      isSimulated: true,
      partialNote: 'Live speed endpoints were unreachable or blocked — showing simulated demo metrics.',
    });
  } catch {
    callbacks.onCancelled();
  }
}
