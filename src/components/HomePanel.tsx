import React, { useState } from 'react';
import {
  DataLimitScope,
  DataUsageEntity,
  LiveSpeedState,
  NetworkInfo,
  SpeedTestHistoryEntity,
  SpeedTestProgress,
  SpeedTestResult,
  TestStage,
} from '../types/models';
import {
  convertToKbps,
  formatDateRelative,
  formatSpeedWithUnit,
  getGrade,
} from '../utils/formatters';
import { TiltCard } from './TiltCard';
import { Icon3DBadge } from './Icon3D';
import { DailyDataLimitBar } from './DailyDataLimitBar';
import { FILE_SIZE_PRESETS_MB, formatDownloadEta } from '../utils/speedInsights';

interface HomePanelProps {
  liveSpeed: LiveSpeedState;
  displayUnit: LiveSpeedState['unit'];
  networkInfo: NetworkInfo;
  todayUsage: DataUsageEntity;
  dailyDataLimitBytes: number;
  dailyDataScope: DataLimitScope;
  recentTests: SpeedTestHistoryEntity[];
  stage: TestStage;
  isTesting: boolean;
  progress: SpeedTestProgress | null;
  lastResult: SpeedTestResult | null;
  testError: string | null;
  onStartTest: () => void;
  onCancelTest: () => void;
  onShareResult: (res: SpeedTestResult) => void;
  onOpenDetails: () => void;
  onViewHistory: () => void;
}

const HOME_GAUGE_MAX_KBPS = 200 * 1000;

// Subtle radial tick marks around the 240-degree speedometer arc
const GAUGE_TICKS = Array.from({ length: 13 }, (_, i) => {
  const deg = -210 + i * 20;
  const rad = (deg * Math.PI) / 180;
  const outer = 108;
  const inner = i % 3 === 0 ? 96 : 101;
  return {
    x1: 130 + Math.cos(rad) * inner,
    y1: 130 + Math.sin(rad) * inner,
    x2: 130 + Math.cos(rad) * outer,
    y2: 130 + Math.sin(rad) * outer,
    major: i % 3 === 0,
  };
});

export const HomePanel: React.FC<HomePanelProps> = ({
  liveSpeed,
  displayUnit,
  networkInfo,
  todayUsage,
  dailyDataLimitBytes,
  dailyDataScope,
  recentTests,
  stage,
  isTesting,
  progress,
  lastResult,
  testError,
  onStartTest,
  onCancelTest,
  onShareResult,
  onOpenDetails,
  onViewHistory,
}) => {
  const [selectedSizeMB, setSelectedSizeMB] = useState<number>(1000);
  const dlKbps = convertToKbps(liveSpeed.downloadSpeed, liveSpeed.unit);
  const ulKbps = convertToKbps(liveSpeed.uploadSpeed, liveSpeed.unit);
  const dlFormatted = formatSpeedWithUnit(dlKbps, displayUnit);
  const ulFormatted = formatSpeedWithUnit(ulKbps, displayUnit);

  let readoutLabel = 'Download';
  let readoutValue = dlFormatted.value;
  let readoutUnit: string = dlKbps > 0 ? dlFormatted.unit : displayUnit;
  let gaugeValueKbps = dlKbps;
  let gaugeMaxKbps = HOME_GAUGE_MAX_KBPS;

  if (isTesting && stage === 'ping' && progress) {
    const ms = progress.pingMs ?? 0;
    readoutLabel = 'Testing Latency';
    readoutValue = ms > 0 ? String(ms) : '--';
    readoutUnit = 'ms';
    gaugeValueKbps = Math.min(ms, 200);
    gaugeMaxKbps = 200;
  } else if (isTesting && stage === 'download' && progress) {
    const spdMbps = progress.currentSpeed ?? 0;
    const fmt = formatSpeedWithUnit(spdMbps * 1000, displayUnit);
    readoutLabel = 'Downloading';
    readoutValue = fmt.value;
    readoutUnit = fmt.unit;
    gaugeValueKbps = spdMbps * 1000;
    gaugeMaxKbps = Math.max(HOME_GAUGE_MAX_KBPS, Math.ceil(spdMbps / 50) * 50 * 1000);
  } else if (isTesting && stage === 'upload' && progress) {
    const spdMbps = progress.currentSpeed ?? 0;
    const fmt = formatSpeedWithUnit(spdMbps * 1000, displayUnit);
    readoutLabel = 'Uploading';
    readoutValue = fmt.value;
    readoutUnit = fmt.unit;
    gaugeValueKbps = spdMbps * 1000;
    gaugeMaxKbps = Math.max(HOME_GAUGE_MAX_KBPS, Math.ceil(spdMbps / 50) * 50 * 1000);
  } else if (stage === 'complete' && lastResult) {
    const fmt = formatSpeedWithUnit(lastResult.downloadResult * 1000, displayUnit);
    readoutLabel = lastResult.isSimulated ? 'Simulated' : 'Download';
    readoutValue = fmt.value;
    readoutUnit = fmt.unit;
    gaugeValueKbps = lastResult.downloadResult * 1000;
    gaugeMaxKbps = Math.max(HOME_GAUGE_MAX_KBPS, Math.ceil(lastResult.downloadResult / 50) * 50 * 1000);
  }

  const fraction = Math.min(Math.max(gaugeValueKbps / gaugeMaxKbps, 0), 1);

  const effectiveMbps =
    stage === 'complete' && lastResult
      ? lastResult.downloadResult
      : dlKbps > 0
        ? dlKbps / 1000
        : recentTests.length > 0
          ? recentTests[0].downloadResult
          : 0;
  const quickEta = formatDownloadEta(selectedSizeMB, effectiveMbps);

  const totalMB = todayUsage.totalData / (1024 * 1024);
  const usageDisplay =
    totalMB >= 1024
      ? `${(totalMB / 1024).toFixed(2)} GB`
      : `${totalMB.toFixed(1)} MB`;

  const visibleRecent = recentTests.slice(0, 3);
  const completeGrade =
    stage === 'complete' && lastResult
      ? getGrade(
          lastResult.downloadResult,
          lastResult.pingScore,
          lastResult.jitter || 0,
          lastResult.packetLoss || 0
        )
      : null;

  const isUploadStage = isTesting && stage === 'upload';

  return (
    <div className="home-grid">
      {/* Primary Focal Anchor: Live Speed Gauge */}
      <TiltCard
        accent={isUploadStage ? 'rose' : 'teal'}
        maxTilt={5}
        className="hero-gauge-card"
        aria-label="Live Speed Overview"
      >
        <div className="hero-gauge-head">
          <div className="card-title-row">
            <Icon3DBadge accent={isUploadStage ? 'rose' : 'teal'} size="sm">
              <svg viewBox="0 0 24 24">
                <path d="M12 14l4-4" />
                <path d="M3.34 19a10 10 0 1 1 17.32 0" />
              </svg>
            </Icon3DBadge>
            <div>
              <h2 className="card-title">Live Speed</h2>
              <p className="card-subtitle">
                {networkInfo.connectionType} · {networkInfo.signalStrength}
              </p>
            </div>
          </div>
          <span className="card-subtitle mono">
            {isTesting && progress
              ? `${Math.round(progress.progress * 100)}%`
              : `0–${Math.round(gaugeMaxKbps / 1000)} Mbps`}
          </span>
        </div>

        <div className="hero-gauge-wrap">
          <svg viewBox="0 0 260 225" aria-hidden="true">
            <defs>
              <linearGradient id="homeArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                {isUploadStage ? (
                  <>
                    <stop offset="0%" stopColor="#fb923c" />
                    <stop offset="52%" stopColor="#ec4899" />
                    <stop offset="100%" stopColor="#8b5cf6" />
                  </>
                ) : (
                  <>
                    <stop offset="0%" stopColor="#10f0b4" />
                    <stop offset="52%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#a855f7" />
                  </>
                )}
              </linearGradient>
            </defs>

            {GAUGE_TICKS.map((t, idx) => (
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
              d="M 48 178 A 94 94 0 1 1 212 178"
              fill="none"
              stroke="var(--track-stroke)"
              strokeWidth="10"
              strokeLinecap="round"
              pathLength={100}
            />
            <path
              d="M 48 178 A 94 94 0 1 1 212 178"
              fill="none"
              stroke="url(#homeArcGrad)"
              strokeWidth="10"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${(fraction * 100).toFixed(2)} 100`}
              style={{ transition: 'stroke-dasharray 240ms cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
          </svg>

          <div className="hero-gauge-readout">
            <span className="readout-label">{readoutLabel}</span>
            <span className="readout-value">{readoutValue}</span>
            <span
              className="readout-unit"
              style={isUploadStage ? { color: 'var(--color-upload)' } : undefined}
            >
              {readoutUnit}
            </span>
          </div>
        </div>

        <div className="metric-strip">
          <div className="metric-cell">
            <span className="metric-val upload">
              {ulKbps > 0 ? `${ulFormatted.value} ${ulFormatted.unit}` : '--'}
            </span>
            <span className="metric-lbl">Upload</span>
          </div>
          <div className="metric-cell">
            <span className="metric-val">
              {liveSpeed.ping > 0 ? `${liveSpeed.ping} ms` : '--'}
            </span>
            <span className="metric-lbl">Ping</span>
          </div>
        </div>

        {isTesting && (
          <div className="home-stage-line" role="status" aria-live="polite">
            <span className={stage === 'ping' ? 'active' : stage === 'download' || stage === 'upload' ? 'done' : ''}>
              Ping
            </span>
            <span className="meta-sep" aria-hidden="true">·</span>
            <span className={stage === 'download' ? 'active' : stage === 'upload' ? 'done' : ''}>
              Download
            </span>
            <span className="meta-sep" aria-hidden="true">·</span>
            <span className={stage === 'upload' ? 'active' : ''}>
              Upload
            </span>
          </div>
        )}

        {!isTesting && stage === 'complete' && lastResult && completeGrade && (
          <div className="home-result-note" role="status" aria-live="polite">
            <span className={`grade-text ${completeGrade.label.toLowerCase()}`}>
              {completeGrade.label}
            </span>
            {lastResult.isSimulated && (
              <>
                <span className="meta-sep" aria-hidden="true">·</span>
                <span className="sim-tag">Simulated</span>
              </>
            )}
            <span className="meta-sep" aria-hidden="true">·</span>
            <span className="card-subtitle">Test complete</span>
            <span className="meta-sep" aria-hidden="true">·</span>
            <button type="button" className="text-link-btn home-details-link" onClick={onOpenDetails}>
              Details
            </button>
          </div>
        )}

        {testError && !isTesting && (
          <div className="notice-banner error" role="alert" style={{ marginBottom: 12 }}>
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{testError}</span>
          </div>
        )}

        {isTesting ? (
          <button type="button" className="btn-danger-outline full-width" onClick={onCancelTest}>
            <svg viewBox="0 0 24 24">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
            Cancel Test
          </button>
        ) : stage === 'complete' && lastResult ? (
          <div className="home-test-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onShareResult(lastResult)}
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
              Run Again
            </button>
          </div>
        ) : (
          <button type="button" className="btn-primary full-width" onClick={onStartTest}>
            <svg viewBox="0 0 24 24">
              <polygon points="5 3 19 12 5 21 5 3" fill="currentColor" stroke="none" />
            </svg>
            Start Speed Test
          </button>
        )}
      </TiltCard>

      {/* Secondary Column: Connection Snapshot + Recent Tests */}
      <div className="home-right-col">
        <TiltCard accent="violet" maxTilt={6} aria-label="Connection Snapshot">
          <div className="card-header">
            <div className="card-title-row">
              <Icon3DBadge accent="violet" size="sm">
                <svg viewBox="0 0 24 24">
                  <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                  <path d="M1.42 9a16 16 0 0 1 21.16 0" />
                  <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                  <line x1="12" y1="20" x2="12.01" y2="20" />
                </svg>
              </Icon3DBadge>
              <h2 className="card-title">Connection</h2>
            </div>
            <span className="card-subtitle">Today</span>
          </div>

          <div className="kv-grid">
            <div className="kv-cell">
              <div className="kv-label">Network Type</div>
              <div className="kv-value">{networkInfo.connectionType || 'Unknown'}</div>
            </div>
            <div className="kv-cell">
              <div className="kv-label">Signal Quality</div>
              <div className="kv-value">{networkInfo.signalStrength || 'Unknown'}</div>
            </div>
            <div className="kv-cell">
              <div className="kv-label">Data Used Today</div>
              <div className="kv-value mono">{usageDisplay}</div>
            </div>
            <div className="kv-cell">
              <div className="kv-label">Provider</div>
              <div className="kv-value" title={networkInfo.ispName}>
                {networkInfo.ispName || 'Local Network'}
              </div>
            </div>
          </div>

          <DailyDataLimitBar
            todayUsage={todayUsage}
            limitBytes={dailyDataLimitBytes}
            scope={dailyDataScope}
            compact
          />

          <div className="eta-strip">
            <div className="eta-strip-head">
              <span className="kv-label">Est. Download Time</span>
              <span className="eta-value mono">{quickEta}</span>
            </div>
            <div className="eta-presets" role="tablist" aria-label="File size preset">
              {FILE_SIZE_PRESETS_MB.map((mb) => (
                <button
                  key={mb}
                  type="button"
                  role="tab"
                  aria-selected={selectedSizeMB === mb}
                  className={`eta-btn${selectedSizeMB === mb ? ' active' : ''}`}
                  onClick={() => setSelectedSizeMB(mb)}
                >
                  {mb >= 1000 ? `${mb / 1000} GB` : `${mb} MB`}
                </button>
              ))}
            </div>
          </div>
        </TiltCard>

        <TiltCard accent="blue" maxTilt={5} style={{ flex: 1 }} aria-label="Recent Speed Tests">
          <div className="card-header">
            <div className="card-title-row">
              <Icon3DBadge accent="blue" size="sm">
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </Icon3DBadge>
              <h2 className="card-title">Recent Tests</h2>
            </div>
            {recentTests.length > 0 && (
              <button type="button" className="text-link-btn" onClick={onViewHistory}>
                View all
              </button>
            )}
          </div>

          {visibleRecent.length > 0 ? (
            <div className="clean-list">
              {visibleRecent.map((item) => {
                const grade = getGrade(
                  item.downloadResult,
                  item.pingScore,
                  item.jitter || 0,
                  item.packetLoss || 0
                );
                const dl = formatSpeedWithUnit(item.downloadResult * 1000, displayUnit);
                const ul = formatSpeedWithUnit(item.uploadResult * 1000, displayUnit);
                return (
                  <div
                    key={item.id}
                    className="clean-row clickable"
                    role="button"
                    tabIndex={0}
                    onClick={onViewHistory}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onViewHistory();
                      }
                    }}
                  >
                    <div className="row-main">
                      <div className="row-title">
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.ispName || 'Unknown'}
                        </span>
                        {item.isSimulated && <span className="sim-tag">Simulated</span>}
                      </div>
                      <div className="meta-line">
                        <span>{formatDateRelative(item.timestamp)}</span>
                        <span className="meta-sep" aria-hidden="true">·</span>
                        <span>{item.connectionType || 'Unknown'}</span>
                        <span className="meta-sep" aria-hidden="true">·</span>
                        <span className={`grade-text ${grade.label.toLowerCase()}`}>
                          {grade.label}
                        </span>
                      </div>
                    </div>
                    <div className="row-metrics">
                      <span className="row-dl">{dl.value} {dl.unit}</span>
                      <span className="row-ul">
                        {item.uploadResult > 0 ? `${ul.value} ${ul.unit} up` : 'Upload N/A'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <Icon3DBadge accent="blue" size="lg">
                <svg viewBox="0 0 24 24">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </Icon3DBadge>
              <h4>No tests recorded yet</h4>
              <p>Run a speed test to track download, upload, ping, and stability over time.</p>
              <button type="button" className="btn-secondary" onClick={onStartTest}>
                Run First Test
              </button>
            </div>
          )}
        </TiltCard>
      </div>
    </div>
  );
};
