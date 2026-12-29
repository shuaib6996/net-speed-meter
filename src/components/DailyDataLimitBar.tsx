import React from 'react';
import { DataLimitScope, DataUsageEntity } from '../types/models';
import { formatDataSize } from '../utils/formatters';
import { getDailyDataLimitStatus } from '../utils/speedInsights';

interface DailyDataLimitBarProps {
  todayUsage: DataUsageEntity;
  limitBytes: number;
  scope: DataLimitScope;
  compact?: boolean;
  labelNote?: string;
}

export const DailyDataLimitBar: React.FC<DailyDataLimitBarProps> = ({
  todayUsage,
  limitBytes,
  scope,
  compact = false,
  labelNote,
}) => {
  const status = getDailyDataLimitStatus(todayUsage, limitBytes, scope);
  if (!status.enabled) return null;

  return (
    <div className={`limit-bar-wrap${compact ? ' compact' : ''}`}>
      <div className="limit-bar-head">
        <span className="limit-bar-label">
          {labelNote ? `Today's ${status.scopeLabel} Limit` : `Daily ${status.scopeLabel} Limit`}
          <span className="meta-sep" aria-hidden="true"> · </span>
          <span className={`limit-status-text ${status.level}`}>{status.statusText}</span>
        </span>
        <span className="limit-bar-nums mono">
          {formatDataSize(status.usedBytes)} / {formatDataSize(status.limitBytes)} ({Math.round(status.pct)}%)
        </span>
      </div>
      <div
        className="limit-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(status.pct)}
        aria-label={`Daily ${status.scopeLabel} usage`}
      >
        <div
          className={`limit-fill ${status.level}`}
          style={{ width: `${status.pct}%` }}
        />
      </div>
    </div>
  );
};
