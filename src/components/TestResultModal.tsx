import React, { useEffect, useState } from 'react';
import { SpeedTestResult, SpeedUnit } from '../types/models';
import { formatSpeedWithUnit, getGrade } from '../utils/formatters';
import {
  evaluateReadiness,
  FILE_SIZE_PRESETS_MB,
  formatDownloadEta,
} from '../utils/speedInsights';
import { TiltCard } from './TiltCard';
import { Icon3DBadge } from './Icon3D';

interface TestResultModalProps {
  open: boolean;
  result: SpeedTestResult | null;
  displayUnit: SpeedUnit;
  onBack: () => void;
  onRunAgain: () => void;
  onShareCard: (result: SpeedTestResult) => void;
}

export const TestResultModal: React.FC<TestResultModalProps> = ({
  open,
  result,
  displayUnit,
  onBack,
  onRunAgain,
  onShareCard,
}) => {
  const [etaSizeMB, setEtaSizeMB] = useState<number>(1000);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onBack]);

  if (!open || !result) return null;

  const grade = getGrade(
    result.downloadResult,
    result.pingScore,
    result.jitter || 0,
    result.packetLoss || 0
  );
  const dlFmt = formatSpeedWithUnit(result.downloadResult * 1000, displayUnit);
  const ulFmt = formatSpeedWithUnit(result.uploadResult * 1000, displayUnit);
  const readiness = evaluateReadiness(
    result.downloadResult,
    result.uploadResult,
    result.pingScore,
    result.jitter || 0,
    result.packetLoss || 0
  );

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resultModalTitle"
      onClick={onBack}
    >
      <TiltCard
        as="div"
        accent="emerald"
        maxTilt={3}
        className="result-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="result-modal-head">
          <button
            type="button"
            className="modal-back-btn"
            onClick={onBack}
            aria-label="Back to Home"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <span>Back</span>
          </button>

          <div className="result-modal-title-wrap">
            <Icon3DBadge accent="emerald" size="xs">
              <svg viewBox="0 0 24 24">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
            </Icon3DBadge>
            <h3 id="resultModalTitle" className="card-title">
              Test Result
            </h3>
          </div>

          <span className="result-modal-grade mono">
            <span className={`grade-text ${grade.label.toLowerCase()}`}>{grade.label}</span>
          </span>
        </div>

        {result.partialNote && (
          <div
            className={`notice-banner ${result.isSimulated ? 'warning' : 'info'}`}
            role="status"
            style={{ marginBottom: 12 }}
          >
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <span>{result.partialNote}</span>
          </div>
        )}

        <div className="metric-strip cols-4" style={{ borderTop: 'none', paddingTop: 2 }}>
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

        <div className="readiness-section">
          <div className="readiness-head">
            <span className="readiness-title">What You Can Do With This Speed</span>
            {result.isSimulated && <span className="sim-tag">Simulated</span>}
          </div>
          <div className="readiness-grid">
            {readiness.map((item) => (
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

        <div className="results-meta-grid" style={{ marginBottom: 16 }}>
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
              {Math.round((result.stabilityIndex || 0) * 100)}% · {(result.packetLoss || 0).toFixed(1)}% loss
            </div>
          </div>
        </div>

        <div className="modal-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onShareCard(result)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            Share Card
          </button>
          <button type="button" className="btn-primary" onClick={onRunAgain}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            Run Again
          </button>
        </div>
      </TiltCard>
    </div>
  );
};
