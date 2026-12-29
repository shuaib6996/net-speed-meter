import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DataLimitScope,
  DataUsageEntity,
  DataUsageTab,
  HistoryView,
  SpeedGrade,
  SpeedTestHistoryEntity,
  SpeedUnit,
} from '../types/models';
import {
  buildDataUsageView,
  formatDataChartLabel,
  formatDataLabel,
  formatDataSize,
  formatDateRelative,
  formatSpeedWithUnit,
  getCurrentDataSummary,
  getGrade,
} from '../utils/formatters';
import { TiltCard } from './TiltCard';
import { Icon3DBadge } from './Icon3D';
import { DailyDataLimitBar } from './DailyDataLimitBar';

interface HistoryPanelProps {
  testHistory: SpeedTestHistoryEntity[];
  dataUsage: DataUsageEntity[];
  todayUsage: DataUsageEntity;
  dailyDataLimitBytes: number;
  dailyDataScope: DataLimitScope;
  displayUnit: SpeedUnit;
  initialView?: HistoryView;
  onRequestDeleteTests: (ids: number[], onConfirmed?: () => void) => void;
  onRequestDeleteDataUsage: (dates: string[], onConfirmed?: () => void) => void;
  onExportCSV: () => void;
  onRunTest: () => void;
}

type GradeFilter = 'All' | SpeedGrade['label'];

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const TrashIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  testHistory,
  dataUsage,
  todayUsage,
  dailyDataLimitBytes,
  dailyDataScope,
  displayUnit,
  initialView = 'dataUsage',
  onRequestDeleteTests,
  onRequestDeleteDataUsage,
  onExportCSV,
  onRunTest,
}) => {
  const [view, setView] = useState<HistoryView>(initialView);
  useEffect(() => {
    setView(initialView);
  }, [initialView]);
  const [dataTab, setDataTab] = useState<DataUsageTab>('daily');
  const [isAreaEditMode, setIsAreaEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isDataEditMode, setIsDataEditMode] = useState(false);
  const [selectedDataIds, setSelectedDataIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState<GradeFilter>('All');
  const chartCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const groupedData = useMemo(
    () => buildDataUsageView(dataUsage, dataTab),
    [dataUsage, dataTab]
  );

  const summaryData = useMemo(
    () => getCurrentDataSummary(groupedData, dataTab),
    [groupedData, dataTab]
  );
  const totalAll = (summaryData.mobileData || 0) + (summaryData.wifiData || 0);

  const maxRowTotal = useMemo(
    () => Math.max(...groupedData.map((r) => r.totalData), 1),
    [groupedData]
  );

  const filteredTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return testHistory.filter((item) => {
      if (gradeFilter !== 'All') {
        const g = getGrade(
          item.downloadResult,
          item.pingScore,
          item.jitter || 0,
          item.packetLoss || 0
        );
        if (g.label !== gradeFilter) return false;
      }
      if (!q) return true;
      return (
        (item.ispName || '').toLowerCase().includes(q) ||
        (item.connectionType || '').toLowerCase().includes(q) ||
        (item.serverLocation || '').toLowerCase().includes(q)
      );
    });
  }, [testHistory, searchQuery, gradeFilter]);

  const areaAverages = useMemo(() => {
    if (testHistory.length === 0) return { dl: 0, ul: 0, ping: 0 };
    const dl = testHistory.reduce((s, r) => s + r.downloadResult, 0) / testHistory.length;
    const ul = testHistory.reduce((s, r) => s + r.uploadResult, 0) / testHistory.length;
    const ping = testHistory.reduce((s, r) => s + r.pingScore, 0) / testHistory.length;
    return { dl, ul, ping };
  }, [testHistory]);

  const drawBarChart = useCallback(() => {
    if (view !== 'dataUsage' || groupedData.length === 0) return;
    const canvas = chartCanvasRef.current;
    if (!canvas) return;
    const displayW = canvas.clientWidth || 380;
    const displayH = canvas.clientHeight || 196;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(displayW * dpr);
    canvas.height = Math.floor(displayH * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, displayW, displayH);

    const styles = getComputedStyle(document.documentElement);
    const gridStroke = styles.getPropertyValue('--grid-stroke').trim() || 'rgba(148,163,184,0.12)';
    const labelColor = styles.getPropertyValue('--text-muted').trim() || '#64748b';
    const monoFont = styles.getPropertyValue('--font-mono').trim() || 'monospace';

    const pad = { top: 20, right: 12, bottom: 30, left: 12 };
    const pw = displayW - pad.left - pad.right;
    const ph = displayH - pad.top - pad.bottom;

    const chartRows = [...groupedData].reverse(); // Oldest -> newest left to right
    let maxBytes = 0;
    for (const d of chartRows) {
      if (d.totalData > maxBytes) maxBytes = d.totalData;
    }
    if (maxBytes === 0) maxBytes = 1;

    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 1;
    for (let g = 0; g <= 3; g++) {
      const gy = pad.top + (ph / 3) * g;
      ctx.beginPath();
      ctx.moveTo(pad.left, gy);
      ctx.lineTo(displayW - pad.right, gy);
      ctx.stroke();
    }

    // Subtle peak label top-left
    ctx.fillStyle = labelColor;
    ctx.font = `10px ${monoFont}`;
    ctx.textAlign = 'left';
    ctx.fillText(formatDataSize(maxBytes), pad.left, 12);

    const barGap = chartRows.length > 10 ? 6 : 12;
    const rawBarWidth = (pw - barGap * (chartRows.length - 1)) / chartRows.length;
    const barWidth = Math.min(48, Math.max(rawBarWidth, 8));
    const totalGroupWidth = barWidth * chartRows.length + barGap * (chartRows.length - 1);
    const offsetX = pad.left + Math.max(0, (pw - totalGroupWidth) / 2);

    const drawRoundedTopRect = (rx: number, ry: number, rw: number, rh: number, r: number) => {
      const radius = Math.min(r, rw / 2, rh);
      ctx.beginPath();
      ctx.moveTo(rx, ry + rh);
      ctx.lineTo(rx, ry + radius);
      ctx.quadraticCurveTo(rx, ry, rx + radius, ry);
      ctx.lineTo(rx + rw - radius, ry);
      ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + radius);
      ctx.lineTo(rx + rw, ry + rh);
      ctx.closePath();
      ctx.fill();
    };

    const minLabelW = dataTab === 'weekly' ? 50 : 44;
    const labelStep = Math.max(1, Math.ceil(minLabelW / Math.max(1, barWidth + barGap)));
    const lastIdx = chartRows.length - 1;

    chartRows.forEach((d, idx) => {
      const x = offsetX + idx * (barWidth + barGap);
      const totalH = d.totalData > 0 ? Math.max(3, (d.totalData / maxBytes) * ph) : 0;
      const wifiH = d.totalData > 0 ? (d.wifiData / d.totalData) * totalH : 0;
      const mobileH = Math.max(0, totalH - wifiH);
      const baseBottom = pad.top + ph;

      // WiFi bottom segment (sky -> indigo vertical gradient)
      if (wifiH > 0) {
        const wifiGrad = ctx.createLinearGradient(0, baseBottom - wifiH, 0, baseBottom);
        wifiGrad.addColorStop(0, '#38bdf8');
        wifiGrad.addColorStop(1, '#6366f1');
        ctx.fillStyle = wifiGrad;
        if (mobileH <= 0) {
          drawRoundedTopRect(x, baseBottom - wifiH, barWidth, wifiH, 6);
        } else {
          ctx.fillRect(x, baseBottom - wifiH, barWidth, wifiH);
        }
      }

      // Mobile top segment (coral -> pink vertical gradient)
      if (mobileH > 0) {
        const mobTop = baseBottom - wifiH - mobileH;
        const mobileGrad = ctx.createLinearGradient(0, mobTop, 0, mobTop + mobileH);
        mobileGrad.addColorStop(0, '#fb923c');
        mobileGrad.addColorStop(1, '#ec4899');
        ctx.fillStyle = mobileGrad;
        drawRoundedTopRect(x, mobTop, barWidth, mobileH, 6);
      }

      // Draw only spaced X-axis labels (always showing the newest bar) to prevent crowding
      const shouldDrawLabel =
        idx === lastIdx || ((lastIdx - idx) % labelStep === 0 && lastIdx - idx >= labelStep);
      if (shouldDrawLabel) {
        ctx.fillStyle = labelColor;
        ctx.font = `10px ${monoFont}`;
        ctx.textAlign = 'center';
        ctx.fillText(
          formatDataChartLabel(d.date, dataTab),
          x + barWidth / 2,
          displayH - 10
        );
      }
    });
  }, [view, groupedData, dataTab]);

  useEffect(() => {
    drawBarChart();
    const canvas = chartCanvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => drawBarChart());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [drawBarChart]);

  const handleSwitchView = (nextView: HistoryView) => {
    setView(nextView);
    setIsAreaEditMode(false);
    setSelectedIds([]);
    setIsDataEditMode(false);
    setSelectedDataIds([]);
  };

  const toggleSelectId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectDataId = (id: string) => {
    setSelectedDataIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const getDatesForIds = (ids: string[]): string[] => {
    const set = new Set<string>();
    for (const id of ids) {
      if (dataTab === 'daily') {
        set.add(id);
      } else {
        const match = groupedData.find((row) => row.id === id);
        if (match) match.dates.forEach((d) => set.add(d));
      }
    }
    return Array.from(set);
  };

  const handleBulkDeleteArea = () => {
    if (selectedIds.length === 0) return;
    onRequestDeleteTests(selectedIds, () => {
      setSelectedIds([]);
      setIsAreaEditMode(false);
    });
  };

  const handleBulkDeleteData = () => {
    if (selectedDataIds.length === 0) return;
    onRequestDeleteDataUsage(getDatesForIds(selectedDataIds), () => {
      setSelectedDataIds([]);
      setIsDataEditMode(false);
    });
  };

  const avgDlFmt = formatSpeedWithUnit(areaAverages.dl * 1000, displayUnit);
  const avgUlFmt = formatSpeedWithUnit(areaAverages.ul * 1000, displayUnit);

  return (
    <div className="usage-layout">
      {/* Top Switch Toolbar */}
      <div className="panel-toolbar">
        <div className="segmented full" role="tablist" aria-label="History view">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'dataUsage'}
            className={`seg-btn${view === 'dataUsage' ? ' active' : ''}`}
            onClick={() => handleSwitchView('dataUsage')}
          >
            Data Usage
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'areaTest'}
            className={`seg-btn${view === 'areaTest' ? ' active' : ''}`}
            onClick={() => handleSwitchView('areaTest')}
          >
            Speed Tests
          </button>
        </div>

        {view === 'dataUsage' && groupedData.length > 0 && (
          <div className="toolbar-controls">
            <div className="segmented full toolbar-timeframe" role="tablist" aria-label="Timeframe">
              {(['daily', 'weekly', 'monthly'] as DataUsageTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={dataTab === tab}
                  className={`seg-btn${dataTab === tab ? ' active' : ''}`}
                  onClick={() => {
                    setDataTab(tab);
                    setIsDataEditMode(false);
                    setSelectedDataIds([]);
                  }}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>
            <div className="toolbar-action-group">
              {isDataEditMode && selectedDataIds.length > 0 && (
                <button
                  type="button"
                  className="btn-danger-solid"
                  style={{ minHeight: 38, padding: '6px 14px' }}
                  onClick={handleBulkDeleteData}
                >
                  Delete ({selectedDataIds.length})
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: 38, padding: '6px 14px' }}
                onClick={() => {
                  setIsDataEditMode((v) => !v);
                  setSelectedDataIds([]);
                }}
              >
                {isDataEditMode ? 'Done' : 'Select'}
              </button>
            </div>
          </div>
        )}

        {view === 'areaTest' && testHistory.length > 0 && (
          <div className="toolbar-action-group">
            {!isAreaEditMode && (
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: 38, padding: '6px 14px' }}
                onClick={onExportCSV}
              >
                Export CSV
              </button>
            )}
            {isAreaEditMode && selectedIds.length > 0 && (
              <button
                type="button"
                className="btn-danger-solid"
                style={{ minHeight: 38, padding: '6px 14px' }}
                onClick={handleBulkDeleteArea}
              >
                Delete ({selectedIds.length})
              </button>
            )}
            <button
              type="button"
              className="btn-secondary"
              style={{ minHeight: 38, padding: '6px 14px' }}
              onClick={() => {
                setIsAreaEditMode((v) => !v);
                setSelectedIds([]);
              }}
            >
              {isAreaEditMode ? 'Done' : 'Select'}
            </button>
          </div>
        )}
      </div>

      {/* ── DATA USAGE VIEW ── */}
      {view === 'dataUsage' && (
        <>
          {groupedData.length > 0 ? (
            <>
              <TiltCard accent="amber" maxTilt={5.5} aria-label="Current Period Summary">
                <div className="card-header" style={{ marginBottom: 8 }}>
                  <div className="card-title-row">
                    <Icon3DBadge accent="amber" size="sm">
                      <svg viewBox="0 0 24 24">
                        <path d="M21.21 15.89A10 10 0 1 1 8 2.83" />
                        <path d="M22 12A10 10 0 0 0 12 2v10z" />
                      </svg>
                    </Icon3DBadge>
                    <h2 className="card-title">{summaryData.periodLabel}</h2>
                  </div>
                  {!summaryData.hasCurrentData && (
                    <span className="card-subtitle">No usage recorded yet</span>
                  )}
                </div>
                <div className="summary-bar">
                  <div className="summary-col">
                    <span className="summary-num mobile">
                      {formatDataSize(summaryData.mobileData || 0)}
                    </span>
                    <span className="summary-lbl">Mobile Data</span>
                  </div>
                  <div className="summary-col">
                    <span className="summary-num wifi">
                      {formatDataSize(summaryData.wifiData || 0)}
                    </span>
                    <span className="summary-lbl">WiFi Data</span>
                  </div>
                  <div className="summary-col">
                    <span className="summary-num total">{formatDataSize(totalAll)}</span>
                    <span className="summary-lbl">Total</span>
                  </div>
                </div>
                <DailyDataLimitBar
                  todayUsage={todayUsage}
                  limitBytes={dailyDataLimitBytes}
                  scope={dailyDataScope}
                  labelNote={dataTab !== 'daily' ? 'today' : undefined}
                />
              </TiltCard>

              <TiltCard accent="blue" maxTilt={5} aria-label="Usage Trend Chart">
                <div className="card-header chart-card-header">
                  <div className="card-title-row">
                    <Icon3DBadge accent="blue" size="sm">
                      <svg viewBox="0 0 24 24">
                        <line x1="18" y1="20" x2="18" y2="10" />
                        <line x1="12" y1="20" x2="12" y2="4" />
                        <line x1="6" y1="20" x2="6" y2="14" />
                      </svg>
                    </Icon3DBadge>
                    <h2 className="card-title">Usage Breakdown</h2>
                  </div>
                  <div className="chart-legend">
                    <span className="legend-item">
                      <span className="legend-swatch mobile" aria-hidden="true" />
                      Mobile
                    </span>
                    <span className="legend-item">
                      <span className="legend-swatch wifi" aria-hidden="true" />
                      WiFi
                    </span>
                  </div>
                </div>
                <canvas ref={chartCanvasRef} className="bar-chart-canvas" />
              </TiltCard>

              <TiltCard accent="violet" maxTilt={3.5} aria-label="Usage Entries">
                <div className="card-header" style={{ marginBottom: 8 }}>
                  <div className="card-title-row">
                    <Icon3DBadge accent="violet" size="sm">
                      <svg viewBox="0 0 24 24">
                        <polygon points="12 2 2 7 12 12 22 7 12 2" />
                        <polyline points="2 17 12 22 22 17" />
                        <polyline points="2 12 12 17 22 12" />
                      </svg>
                    </Icon3DBadge>
                    <h2 className="card-title">Entries</h2>
                  </div>
                  <span className="card-subtitle mono">{groupedData.length} periods</span>
                </div>
                <div className="clean-list">
                  {groupedData.map((item) => {
                    const checked = selectedDataIds.includes(item.id);
                    const totalPct = Math.min((item.totalData / maxRowTotal) * 100, 100);
                    const mobilePct =
                      item.totalData > 0 ? (item.mobileData / item.totalData) * totalPct : 0;
                    const wifiPct =
                      item.totalData > 0 ? (item.wifiData / item.totalData) * totalPct : 0;

                    return (
                      <div
                        key={item.id}
                        className={`usage-row${isDataEditMode ? ' selectable' : ''}`}
                        onClick={isDataEditMode ? () => toggleSelectDataId(item.id) : undefined}
                      >
                        {isDataEditMode ? (
                          <div className={`checkbox-box${checked ? ' checked' : ''}`}>
                            {checked && <CheckIcon />}
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="icon-action-btn"
                            aria-label={`Delete usage for ${formatDataLabel(item.date, dataTab)}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRequestDeleteDataUsage(getDatesForIds([item.id]));
                            }}
                          >
                            <TrashIcon />
                          </button>
                        )}
                        <div className="usage-row-main">
                          <div className="usage-row-top">
                            <span className="usage-row-label">
                              {formatDataLabel(item.date, dataTab)}
                            </span>
                            <span className="usage-row-total">
                              {formatDataSize(item.totalData)}
                            </span>
                          </div>
                          <div className="usage-bar-track" aria-hidden="true">
                            {mobilePct > 0 && (
                              <div className="usage-bar-seg mobile" style={{ width: `${mobilePct}%` }} />
                            )}
                            {wifiPct > 0 && (
                              <div className="usage-bar-seg wifi" style={{ width: `${wifiPct}%` }} />
                            )}
                          </div>
                          <div className="usage-row-detail">
                            <span className="m">Mobile {formatDataSize(item.mobileData)}</span>
                            <span className="meta-sep" aria-hidden="true">·</span>
                            <span className="w">WiFi {formatDataSize(item.wifiData)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </TiltCard>
            </>
          ) : (
            <TiltCard accent="teal" maxTilt={5.5}>
              <div className="empty-state">
                <Icon3DBadge accent="teal" size="lg">
                  <svg viewBox="0 0 24 24">
                    <path d="M12 2a10 10 0 1 0 10 10H12V2z" />
                  </svg>
                </Icon3DBadge>
                <h4>No usage data yet</h4>
                <p>Data consumed during speed tests is automatically tracked here.</p>
                <button type="button" className="btn-primary" onClick={onRunTest}>
                  Run Speed Test
                </button>
              </div>
            </TiltCard>
          )}
        </>
      )}

      {/* ── SPEED TESTS HISTORY VIEW ── */}
      {view === 'areaTest' && (
        <>
          {testHistory.length > 0 ? (
            <>
              <TiltCard accent="emerald" maxTilt={5.5} aria-label="Test Averages">
                <div className="summary-bar cols-4" style={{ padding: '4px 0' }}>
                  <div className="summary-col">
                    <span className="summary-num total">
                      {areaAverages.dl > 0 ? avgDlFmt.value : '--'}
                    </span>
                    <span className="summary-lbl">
                      Avg Down ({areaAverages.dl > 0 ? avgDlFmt.unit || displayUnit : displayUnit})
                    </span>
                  </div>
                  <div className="summary-col">
                    <span className="summary-num wifi">
                      {areaAverages.ul > 0 ? avgUlFmt.value : '--'}
                    </span>
                    <span className="summary-lbl">
                      Avg Up ({areaAverages.ul > 0 ? avgUlFmt.unit || displayUnit : displayUnit})
                    </span>
                  </div>
                  <div className="summary-col">
                    <span className="summary-num">{Math.round(areaAverages.ping)}</span>
                    <span className="summary-lbl">Avg Ping (ms)</span>
                  </div>
                  <div className="summary-col">
                    <span className="summary-num">{testHistory.length}</span>
                    <span className="summary-lbl">Total Tests</span>
                  </div>
                </div>
              </TiltCard>

              <TiltCard accent="blue" maxTilt={3.5} aria-label="Test Results History">
                <div className="filter-toolbar">
                  <div className="search-input-wrap">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                      type="search"
                      className="search-input"
                      aria-label="Filter test history"
                      placeholder="Search provider, network, or server"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>

                  <div className="segmented" role="tablist" aria-label="Filter by grade">
                    {(['All', 'Excellent', 'Good', 'Fair', 'Poor'] as GradeFilter[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        role="tab"
                        aria-selected={gradeFilter === g}
                        className={`seg-btn${gradeFilter === g ? ' active' : ''}`}
                        onClick={() => setGradeFilter(g)}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTests.length > 0 ? (
                  <div className="clean-list">
                    {filteredTests.map((item) => {
                      const grade = getGrade(
                        item.downloadResult,
                        item.pingScore,
                        item.jitter || 0,
                        item.packetLoss || 0
                      );
                      const checked = selectedIds.includes(item.id);
                      const dlFmt = formatSpeedWithUnit(item.downloadResult * 1000, displayUnit);
                      const ulFmt = formatSpeedWithUnit(item.uploadResult * 1000, displayUnit);
                      const timeStr = new Date(item.timestamp).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                      });

                      return (
                        <div
                          key={item.id}
                          className={`clean-row${isAreaEditMode ? ' clickable' : ''}`}
                          onClick={isAreaEditMode ? () => toggleSelectId(item.id) : undefined}
                        >
                          {isAreaEditMode ? (
                            <div className={`checkbox-box${checked ? ' checked' : ''}`}>
                              {checked && <CheckIcon />}
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label="Delete test result"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestDeleteTests([item.id]);
                              }}
                            >
                              <TrashIcon />
                            </button>
                          )}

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
                              <span>{timeStr}</span>
                              <span className="meta-sep" aria-hidden="true">·</span>
                              <span>{item.connectionType || 'Unknown'}</span>
                              <span className="meta-sep" aria-hidden="true">·</span>
                              <span>{item.pingScore} ms</span>
                              <span className="meta-sep" aria-hidden="true">·</span>
                              <span className={`grade-text ${grade.label.toLowerCase()}`}>
                                {grade.label}
                              </span>
                            </div>
                          </div>

                          <div className="row-metrics">
                            <span className="row-dl">{dlFmt.value} {dlFmt.unit}</span>
                            <span className="row-ul">
                              {item.uploadResult > 0
                                ? `${ulFmt.value} ${ulFmt.unit} up`
                                : 'Upload N/A'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state" style={{ padding: '28px 16px' }}>
                    <h4>No matching tests</h4>
                    <p>Try clearing your search or selecting a different grade filter.</p>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setSearchQuery('');
                        setGradeFilter('All');
                      }}
                    >
                      Clear Filters
                    </button>
                  </div>
                )}
              </TiltCard>
            </>
          ) : (
            <TiltCard accent="violet" maxTilt={5.5}>
              <div className="empty-state">
                <Icon3DBadge accent="violet" size="lg">
                  <svg viewBox="0 0 24 24">
                    <path d="M12 20V10" />
                    <path d="M18 20V4" />
                    <path d="M6 20v-4" />
                  </svg>
                </Icon3DBadge>
                <h4>No speed tests yet</h4>
                <p>Run your first test to compare download, upload, latency, and stability.</p>
                <button type="button" className="btn-primary" onClick={onRunTest}>
                  Run Speed Test
                </button>
              </div>
            </TiltCard>
          )}
        </>
      )}
    </div>
  );
};
