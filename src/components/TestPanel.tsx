import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  SpeedTestProgress,
  SpeedTestResult,
  SpeedUnit,
  TestStage,
} from '../types/models';
import { DEFAULT_SERVERS } from '../services/networkInfo';
import { formatSpeedWithUnit, getGrade } from '../utils/formatters';
import { TiltCard } from './TiltCard';
import { Icon3DBadge } from './Icon3D';
import {
  evaluateReadiness,
  FILE_SIZE_PRESETS_MB,
  formatDownloadEta,
} from '../utils/speedInsights';

interface TestPanelProps {
  selectedServerId: string;
  onSelectServer: (id: string) => void;
  displayUnit: SpeedUnit;
  stage: TestStage;
  isRunning: boolean;
  progress: SpeedTestProgress | null;
  graphPoints: number[];
  result: SpeedTestResult | null;
  errorMsg: string | null;
  onStartTest: () => void;
  onCancelTest: () => void;
  onShareResult: (result: SpeedTestResult) => void;
}

const SEMI_TICKS = Array.from({ length: 11 }, (_, i) => {
  const deg = -180 + i * 18;
  const rad = (deg * Math.PI) / 180;
  const outer = 104;
  const inner = i % 5 === 0 ? 92 : 97;
  return {
    x1: 120 + Math.cos(rad) * inner,
    y1: 132 + Math.sin(rad) * inner,
    x2: 120 + Math.cos(rad) * outer,
    y2: 132 + Math.sin(rad) * outer,
    major: i % 5 === 0,
  };
});

export const TestPanel: React.FC<TestPanelProps> = ({
  selectedServerId,
  onSelectServer,
  displayUnit,
  stage,
  isRunning,
  progress,
  graphPoints,
  result,
  errorMsg,
  onStartTest,
  onCancelTest,
  onShareResult,
}) => {
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [etaSizeMB, setEtaSizeMB] = useState<number>(1000);

  const selectedServer =
    DEFAULT_SERVERS.find((s) => s.id === selectedServerId) || DEFAULT_SERVERS[0];
  const approxDlMb = (
    (selectedServer.downloadSizes || []).reduce((a, b) => a + b, 0) / 1_000_000
  ).toFixed(1);
  const approxUlMb = (
    (selectedServer.uploadSizes || []).reduce((a, b) => a + b, 0) / 1_000_000
  ).toFixed(1);

  const formatMbps = (mbps: number) => {
    if (mbps <= 0) return { value: '0.0', unit: displayUnit };
    return formatSpeedWithUnit(mbps * 1000, displayUnit);
  };

  const peakPoint = graphPoints.length > 0 ? Math.max(...graphPoints) : 0;
  let gaugeValue = 0;
  let gaugeMax = Math.max(200, Math.ceil(peakPoint / 50) * 50);
  let stageLabel = 'Ready';
  let displayNumber = '--';
  let gaugeUnit: string = displayUnit;

  if (stage === 'ping' && progress) {
    stageLabel = 'Testing Latency';
    gaugeUnit = 'ms';
    const ms = progress.pingMs ?? 0;
    displayNumber = ms > 0 ? String(ms) : '--';
    gaugeValue = Math.min(ms, 200);
    gaugeMax = 200;
  } else if (stage === 'download' && progress) {
    stageLabel = 'Downloading';
    const fmt = formatMbps(progress.currentSpeed ?? 0);
    displayNumber = fmt.value;
    gaugeUnit = fmt.unit;
    gaugeValue = progress.currentSpeed ?? 0;
    gaugeMax = Math.max(200, Math.ceil(Math.max(gaugeValue, peakPoint) / 50) * 50);
  } else if (stage === 'upload' && progress) {
    stageLabel = 'Uploading';
    const fmt = formatMbps(progress.currentSpeed ?? 0);
    displayNumber = fmt.value;
    gaugeUnit = fmt.unit;
    gaugeValue = progress.currentSpeed ?? 0;
    gaugeMax = Math.max(200, Math.ceil(Math.max(gaugeValue, peakPoint) / 50) * 50);
  } else if (stage === 'complete' && result) {
    stageLabel = result.isSimulated ? 'Simulated Result' : 'Download Complete';
    const fmt = formatMbps(result.downloadResult);
    displayNumber = fmt.value;
    gaugeUnit = fmt.unit;
    gaugeValue = result.downloadResult;
    gaugeMax = Math.max(200, Math.ceil(result.downloadResult / 50) * 50);
  }

  const fraction = Math.min(Math.max(gaugeValue / gaugeMax, 0), 1);
  const needleAngle = -90 + fraction * 180;
  const activeStrokeColor = stage === 'upload' ? 'var(--color-upload)' : 'var(--primary)';

  const drawGraph = useCallback(() => {
    const canvas = graphCanvasRef.current;
    if (!canvas) return;
    const displayW = canvas.clientWidth || 380;
    const displayH = canvas.clientHeight || 148;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(displayW * dpr);
    canvas.height = Math.floor(displayH * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, displayW, displayH);

    const styles = getComputedStyle(document.documentElement);
    const gridStroke = styles.getPropertyValue('--grid-stroke').trim() || 'rgba(148,163,184,0.12)';
    const isUpload = stage === 'upload';

    const pad = { top: 10, right: 8, bottom: 14, left: 8 };
    const pw = displayW - pad.left - pad.right;
    const ph = displayH - pad.top - pad.bottom;

    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const gy = pad.top + (ph / 3) * i;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(displayW - pad.right, gy);
      ctx.stroke();
    }

    if (graphPoints.length < 2) return;

    const maxVal = Math.max(...graphPoints, 1);
    const denom = Math.max(graphPoints.length - 1, 1);

    const fillGrad = ctx.createLinearGradient(0, pad.top, 0, displayH - pad.bottom);
    if (isUpload) {
      fillGrad.addColorStop(0, 'rgba(236, 72, 153, 0.32)');
      fillGrad.addColorStop(0.55, 'rgba(251, 146, 60, 0.16)');
      fillGrad.addColorStop(1, 'rgba(139, 92, 246, 0.02)');
    } else {
      fillGrad.addColorStop(0, 'rgba(56, 189, 248, 0.30)');
      fillGrad.addColorStop(0.55, 'rgba(16, 240, 180, 0.16)');
      fillGrad.addColorStop(1, 'rgba(139, 92, 246, 0.02)');
    }

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pad.left, displayH - pad.bottom);
    graphPoints.forEach((pt, idx) => {
      const x = pad.left + (idx / denom) * pw;
      const y = pad.top + ph - (pt / maxVal) * ph;
      ctx.lineTo(x, y);
    });
    ctx.lineTo(displayW - pad.right, displayH - pad.bottom);
    ctx.closePath();
    ctx.fillStyle = fillGrad;
    ctx.fill();
    ctx.restore();

    const lineGrad = ctx.createLinearGradient(pad.left, 0, displayW - pad.right, 0);
    if (isUpload) {
      lineGrad.addColorStop(0, '#fb923c');
      lineGrad.addColorStop(0.52, '#ec4899');
      lineGrad.addColorStop(1, '#8b5cf6');
    } else {
      lineGrad.addColorStop(0, '#10f0b4');
      lineGrad.addColorStop(0.52, '#38bdf8');
      lineGrad.addColorStop(1, '#8b5cf6');
    }

    ctx.beginPath();
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    graphPoints.forEach((pt, idx) => {
      const x = pad.left + (idx / denom) * pw;
      const y = pad.top + ph - (pt / maxVal) * ph;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }, [graphPoints, stage]);

  useEffect(() => {
    drawGraph();
    const canvas = graphCanvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => drawGraph());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [drawGraph]);

  const stageOrder: Array<{ id: TestStage; label: string }> = [
    { id: 'ping', label: 'Ping' },
    { id: 'download', label: 'Download' },
    { id: 'upload', label: 'Upload' },
  ];
  const stageIdxMap: Record<TestStage, number> = {
    idle: -1,
    ping: 0,
    download: 1,
    upload: 2,
    complete: 3,
  };
  const activeIdx = stageIdxMap[stage];

  const grade = result
    ? getGrade(result.downloadResult, result.pingScore, result.jitter || 0, result.packetLoss || 0)
    : null;
  const dlFmt = result ? formatMbps(result.downloadResult) : null;
  const ulFmt = result ? formatMbps(result.uploadResult) : null;
  const peakFmt = formatMbps(peakPoint);

  return (
    <div className="test-grid">
      {/* Left Column: Live Instrument Gauge & Controls */}
      <TiltCard
        accent={stage === 'upload' ? 'rose' : 'teal'}
        maxTilt={5}
        className="test-gauge-card"
        aria-label="Speed Test Gauge"
      >
        <div className="test-stage-bar" role="status" aria-live="polite">
          {stageOrder.map((st, idx) => {
            const isDone = idx < activeIdx;
            const isActive = idx === activeIdx && stage !== 'complete';
            return (
              <div
                key={st.id}
                className={`stage-step${isActive ? ' active' : ''}${isDone ? ' done' : ''}`}
              >
                <span className="stage-step-label">
                  {isDone && (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                  {st.label}
                </span>
              </div>
            );
          })}
        </div>

        <div className="test-gauge-wrap">
          <svg viewBox="0 0 240 160" aria-hidden="true">
            <defs>
              <linearGradient id="testLiveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                {stage === 'upload' ? (
                  <>
                    <stop offset="0%" stopColor="#fb923c" />
                    <stop offset="52%" stopColor="#ec4899" />
                    <stop offset="100%" stopColor="#8b5cf6" />
                  </>
                ) : (
                  <>
                    <stop offset="0%" stopColor="#10f0b4" />
                    <stop offset="52%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#8b5cf6" />
                  </>
                )}
              </linearGradient>
            </defs>
            {SEMI_TICKS.map((t, idx) => (
              <line
                key={idx}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={t.major ? 'var(--border-strong)' : 'var(--track-stroke)'}
                strokeWidth={t.major ? 2 : 1.2}
                strokeLinecap="round"
              />
            ))}
            <path
              d="M 28 132 A 92 92 0 0 1 212 132"
              fill="none"
              stroke="var(--track-stroke)"
              strokeWidth="10"
              strokeLinecap="round"
              pathLength={100}
            />
            <path
              d="M 28 132 A 92 92 0 0 1 212 132"
              fill="none"
              stroke="url(#testLiveGrad)"
              strokeWidth="10"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${(fraction * 100).toFixed(2)} 100`}
              style={{ transition: 'stroke-dasharray 220ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
            <g
              style={{
                transform: `rotate(${needleAngle}deg)`,
                transformOrigin: '120px 132px',
                transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <line
                x1="120"
                y1="132"
                x2="120"
                y2="52"
                stroke={activeStrokeColor}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx="120" cy="132" r="7" fill="var(--surface)" stroke={activeStrokeColor} strokeWidth="2.5" />
            </g>
          </svg>
          <div className="test-gauge-readout">
            <span className="readout-label">{stageLabel}</span>
            <span className="readout-value" style={{ fontSize: 'clamp(2.1rem, 4.5vw, 2.75rem)' }}>
              {displayNumber}
            </span>
            <span className="readout-unit" style={{ color: activeStrokeColor }}>
              {gaugeUnit}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="notice-banner error" role="alert">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{errorMsg}</span>
          </div>
        )}

        {!isRunning ? (
          <button type="button" className="btn-primary full-width" onClick={onStartTest}>
            <svg viewBox="0 0 24 24">
              {result ? (
                <>
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </>
              ) : (
                <polygon points="5 3 19 12 5 21 5 3" fill="currentColor" stroke="none" />
              )}
            </svg>
            {result ? 'Run Again' : 'Start Test'}
          </button>
        ) : (
          <button type="button" className="btn-danger-outline full-width" onClick={onCancelTest}>
            <svg viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
            Cancel Test
          </button>
        )}
      </TiltCard>

      {/* Right Column: Test Profile, Live Waveform, and Results */}
      <div className="test-right-col">
        {!isRunning && (
          <TiltCard accent="violet" maxTilt={5.5} aria-label="Test Profile">
            <div className="card-header" style={{ marginBottom: 12 }}>
              <div className="card-title-row">
                <Icon3DBadge accent="violet" size="sm">
                  <svg viewBox="0 0 24 24">
                    <line x1="4" y1="21" x2="4" y2="14" />
                    <line x1="4" y1="10" x2="4" y2="3" />
                    <line x1="12" y1="21" x2="12" y2="12" />
                    <line x1="12" y1="8" x2="12" y2="3" />
                    <line x1="20" y1="21" x2="20" y2="16" />
                    <line x1="20" y1="12" x2="20" y2="3" />
                    <line x1="1" y1="14" x2="7" y2="14" />
                    <line x1="9" y1="8" x2="15" y2="8" />
                    <line x1="17" y1="16" x2="23" y2="16" />
                  </svg>
                </Icon3DBadge>
                <h2 className="card-title">Test Profile</h2>
              </div>
              <span className="card-subtitle">Cloudflare Edge</span>
            </div>
            <div className="profile-grid" role="tablist" aria-label="Select test profile">
              {DEFAULT_SERVERS.map((server) => (
                <button
                  key={server.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedServerId === server.id}
                  className={`profile-btn${selectedServerId === server.id ? ' active' : ''}`}
                  onClick={() => onSelectServer(server.id)}
                >
                  {server.name}
                </button>
              ))}
            </div>
            <p className="profile-desc mono">
              {selectedServer.pingSamples ?? 10} ping samples · {approxDlMb} MB download · {approxUlMb} MB upload
            </p>
          </TiltCard>
        )}

        <TiltCard accent="blue" maxTilt={5.5} aria-label="Throughput Waveform">
          <div className="graph-head">
            <div className="card-title-row">
              <Icon3DBadge accent={stage === 'upload' ? 'rose' : 'blue'} size="sm">
                <svg viewBox="0 0 24 24">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </Icon3DBadge>
              <h2 className="card-title">
                {stage === 'upload' ? 'Upload Curve' : 'Throughput Curve'}
              </h2>
            </div>
            {peakPoint > 0 && (
              <span className="card-subtitle mono">
                Peak {peakFmt.value} {peakFmt.unit}
              </span>
            )}
          </div>
          {graphPoints.length > 0 || isRunning ? (
            <canvas ref={graphCanvasRef} className="graph-canvas" />
          ) : (
            <div className="graph-placeholder">
              Live speed curve appears during download and upload
            </div>
          )}
        </TiltCard>

        {result && !isRunning && result.partialNote && (
          <div className={`notice-banner ${result.isSimulated ? 'warning' : 'info'}`} role="status">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{result.partialNote}</span>
          </div>
        )}

        {result && !isRunning && grade && dlFmt && ulFmt && (
          <TiltCard accent="emerald" maxTilt={5} aria-label="Speed Test Results">
            <div className="card-header">
              <div className="card-title-row">
                <Icon3DBadge accent="emerald" size="sm">
                  <svg viewBox="0 0 24 24">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </Icon3DBadge>
                <div>
                  <h2 className="card-title">Results</h2>
                  <div className="meta-line" style={{ marginTop: 2 }}>
                  <span className={`grade-text ${grade.label.toLowerCase()}`}>
                    {grade.label}
                  </span>
                  {result.isSimulated && (
                    <>
                      <span className="meta-sep" aria-hidden="true">·</span>
                      <span className="sim-tag">Simulated</span>
                    </>
                  )}
                  </div>
                </div>
              </div>
              <span className="card-subtitle mono">{(result.packetLoss || 0).toFixed(1)}% loss</span>
            </div>

            <div className="metric-strip cols-4" style={{ borderTop: 'none', paddingTop: 0 }}>
              <div className="metric-cell">
                <span className="metric-val accent">{dlFmt.value}</span>
                <span className="metric-lbl">{dlFmt.unit} Down</span>
              </div>
              <div className="metric-cell">
                <span className="metric-val upload">
                  {result.uploadResult > 0 ? ulFmt.value : '--'}
                </span>
                <span className="metric-lbl">
                  {result.uploadResult > 0 ? `${ulFmt.unit} Up` : 'Up N/A'}
                </span>
              </div>
              <div className="metric-cell">
                <span className="metric-val">{result.pingScore}</span>
                <span className="metric-lbl">ms Ping</span>
              </div>
              <div className="metric-cell">
                <span className="metric-val">{(result.jitter || 0).toFixed(1)}</span>
                <span className="metric-lbl">ms Jitter</span>
              </div>
            </div>

            <div className="results-meta-grid">
              <div>
                <div className="kv-label">Provider</div>
                <div className="kv-value">{result.ispName || 'Unknown'}</div>
              </div>
              <div>
                <div className="kv-label">Connection</div>
                <div className="kv-value">{result.connectionType || 'Unknown'}</div>
              </div>
              <div>
                <div className="kv-label">Server</div>
                <div className="kv-value">{result.serverLocation || 'Unknown'}</div>
              </div>
              <div>
                <div className="kv-label">Stability</div>
                <div className="kv-value mono">
                  {Math.round((result.stabilityIndex || 0) * 100)}%
                </div>
              </div>
            </div>

            <div className="readiness-section">
              <div className="readiness-head">
                <span className="readiness-title">What You Can Do With This Speed</span>
                {result.isSimulated && <span className="sim-tag">Based on estimate</span>}
              </div>
              <div className="readiness-grid">
                {evaluateReadiness(
                  result.downloadResult,
                  result.uploadResult,
                  result.pingScore,
                  result.jitter || 0,
                  result.packetLoss || 0
                ).map((item) => (
                  <div key={item.id} className="readiness-item">
                    <div className="readiness-item-top">
                      <span className="readiness-item-name">{item.title}</span>
                      <span className={`readiness-item-status ${item.level}`}>{item.status}</span>
                    </div>
                    <p className="readiness-item-detail">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="eta-strip">
              <div className="eta-strip-head">
                <span className="kv-label">Download Time Calculator</span>
                <span className="eta-value mono">
                  {formatDownloadEta(etaSizeMB, result.downloadResult)}
                </span>
              </div>
              <div className="eta-presets" role="tablist" aria-label="Download file size">
                {FILE_SIZE_PRESETS_MB.map((mb) => (
                  <button
                    key={mb}
                    type="button"
                    role="tab"
                    aria-selected={etaSizeMB === mb}
                    className={`eta-btn${etaSizeMB === mb ? ' active' : ''}`}
                    onClick={() => setEtaSizeMB(mb)}
                  >
                    {mb >= 1000 ? `${mb / 1000} GB` : `${mb} MB`}
                  </button>
                ))}
              </div>
            </div>

            <div className="results-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onShareResult(result)}
              >
                <svg viewBox="0 0 24 24">
                  <rect x="3" y="3" width="18" height="18" rx="3" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
                Share Card
              </button>
              <button type="button" className="btn-primary" onClick={onStartTest}>
                <svg viewBox="0 0 24 24">
                  <polyline points="23 4 23 10 17 10" />
                  <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
                </svg>
                Test Again
              </button>
            </div>
          </TiltCard>
        )}
      </div>
    </div>
  );
};
