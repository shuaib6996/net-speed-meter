import React, { useId, useMemo } from 'react';

export interface SpeedometerGaugeProps {
  /** Current raw numeric value (Mbps for download/upload, or ms for ping) */
  value: number;
  /** Formatted primary readout string shown in the center (e.g. "10.0") */
  displayValue: string;
  /** Unit text shown beneath the primary readout (e.g. "Mbps", "kbps", "ms") */
  unit: string;
  /** Small descriptor above the readout (e.g. "Download", "Uploading") */
  label: string;
  /** Optional subtle caption beneath the unit (e.g. "4G · Good" or "Peak 74.0") */
  caption?: string;
  /** Color mode: download (teal-cyan-violet) or upload (amber-pink-violet) */
  variant?: 'download' | 'upload';
  /** Scale mode: nonlinear speed curve or linear latency ms curve */
  mode?: 'speed' | 'ping';
  /** Optional max hint (used to auto-expand speed scale past 200 Mbps when needed) */
  maxHint?: number;
  /** True while an active test is running for subtle live glow pulse */
  active?: boolean;
  /** Accessible label for the gauge */
  ariaLabel?: string;
  /** Visual size preset */
  size?: 'hero' | 'compact';
}

const SPEED_STOPS_BASE = [0, 5, 10, 25, 50, 100, 150, 200];
const SPEED_STOPS_HIGH = [0, 10, 25, 50, 100, 250, 400, 500];
const SPEED_STOPS_GIG = [0, 25, 50, 100, 250, 500, 750, 1000];
const PING_STOPS = [0, 25, 50, 100, 150, 200];

const START_DEG = -216;
const END_DEG = 36;
const SWEEP_DEG = END_DEG - START_DEG; // 252°
const CX = 150;
const CY = 152;
const RADIUS = 112;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = degToRad(angleDeg);
  return {
    x: cx + Math.cos(rad) * r,
    y: cy + Math.sin(rad) * r,
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? 0 : 1;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/**
 * Maps a numeric value onto [0, 1] using piecewise-linear Speedtest-style stops
 * so everyday speeds (like 5–25 Mbps) move the needle noticeably and read clearly.
 */
function valueToFraction(value: number, stops: number[]): number {
  if (!Number.isFinite(value) || value <= stops[0]) return 0;
  const maxVal = stops[stops.length - 1];
  if (value >= maxVal) return 1;

  const segments = stops.length - 1;
  for (let i = 0; i < segments; i++) {
    const low = stops[i];
    const high = stops[i + 1];
    if (value <= high) {
      const local = (value - low) / (high - low);
      return (i + local) / segments;
    }
  }
  return 1;
}

export const SpeedometerGauge: React.FC<SpeedometerGaugeProps> = ({
  value,
  displayValue,
  unit,
  label,
  caption,
  variant = 'download',
  mode = 'speed',
  maxHint = 200,
  active = false,
  ariaLabel = 'Speedometer Gauge',
  size = 'hero',
}) => {
  const rawId = useId().replace(/:/g, '');
  const gradId = `sg-grad-${rawId}`;
  const glowId = `sg-glow-${rawId}`;
  const haloId = `sg-halo-${rawId}`;

  const stops = useMemo(() => {
    if (mode === 'ping') return PING_STOPS;
    const peak = Math.max(value || 0, maxHint || 0);
    if (peak > 500) return SPEED_STOPS_GIG;
    if (peak > 200) return SPEED_STOPS_HIGH;
    return SPEED_STOPS_BASE;
  }, [mode, maxHint, value]);

  const fraction = valueToFraction(Math.max(0, value || 0), stops);
  const currentAngle = START_DEG + fraction * SWEEP_DEG;

  const fullArcPath = useMemo(() => describeArc(CX, CY, RADIUS, START_DEG, END_DEG), []);
  const innerRingPath = useMemo(() => describeArc(CX, CY, RADIUS - 19, START_DEG, END_DEG), []);
  const outerBezelPath = useMemo(() => describeArc(CX, CY, RADIUS + 16, START_DEG, END_DEG), []);

  // Build tick marks: 4 subdivisions per stop segment
  const ticks = useMemo(() => {
    const segments = stops.length - 1;
    const totalMinor = segments * 4;
    return Array.from({ length: totalMinor + 1 }, (_, idx) => {
      const tickFrac = idx / totalMinor;
      const deg = START_DEG + tickFrac * SWEEP_DEG;
      const isMajor = idx % 4 === 0;
      const isMid = !isMajor && idx % 2 === 0;
      const outer = RADIUS - 10;
      const inner = isMajor ? RADIUS - 21 : isMid ? RADIUS - 16.5 : RADIUS - 14;
      const p1 = polarToCartesian(CX, CY, inner, deg);
      const p2 = polarToCartesian(CX, CY, outer, deg);
      return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, isMajor, isMid, frac: tickFrac };
    });
  }, [stops]);

  // Scale numerals tucked neatly inside the tick ring with generous center clearance
  const scaleLabels = useMemo(() => {
    const segments = stops.length - 1;
    return stops.map((stopVal, idx) => {
      const frac = idx / segments;
      const deg = START_DEG + frac * SWEEP_DEG;
      const pos = polarToCartesian(CX, CY, RADIUS - 30, deg);
      const text = stopVal >= 1000 ? `${stopVal / 1000}G` : String(stopVal);
      return { x: pos.x, y: pos.y, text, frac };
    });
  }, [stops]);

  // Exact beacon tip position on the main progress arc
  const tipPos = polarToCartesian(CX, CY, RADIUS, currentAngle);
  // Subtle triangular pointer chevron anchored just outside the track
  const ptrTip = polarToCartesian(CX, CY, RADIUS - 7, currentAngle);
  const ptrLeft = polarToCartesian(CX, CY, RADIUS + 12, currentAngle - 2.3);
  const ptrRight = polarToCartesian(CX, CY, RADIUS + 12, currentAngle + 2.3);

  const isUpload = variant === 'upload';
  const strokeStops = isUpload
    ? { c1: '#fb923c', c2: '#ec4899', c3: '#8b5cf6', tip: '#fdf2f8', glow: 'rgba(236, 72, 153, 0.52)', unitColor: 'var(--color-upload)' }
    : { c1: '#10f0b4', c2: '#38bdf8', c3: '#a855f7', tip: '#ecfeff', glow: 'rgba(56, 189, 248, 0.50)', unitColor: 'var(--primary)' };

  const activeTipColor =
    fraction < 0.35 ? strokeStops.c1 : fraction < 0.72 ? strokeStops.c2 : strokeStops.c3;

  const hasProgress = fraction > 0.004;
  const dashValue = `${(fraction * 100).toFixed(2)} 100`;

  return (
    <div
      className={`sg-wrap sg-${size}${active ? ' is-active' : ''}${isUpload ? ' is-upload' : ''}`}
      role="img"
      aria-label={`${ariaLabel}: ${label} ${displayValue} ${unit}`}
    >
      <div className="sg-dial">
        <svg viewBox="0 0 300 250" className="sg-svg" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={strokeStops.c1} />
              <stop offset="50%" stopColor={strokeStops.c2} />
              <stop offset="100%" stopColor={strokeStops.c3} />
            </linearGradient>

            <radialGradient id={haloId} cx="50%" cy="54%" r="48%">
              <stop offset="0%" stopColor={strokeStops.c2} stopOpacity={active ? '0.20' : '0.11'} />
              <stop offset="55%" stopColor={strokeStops.c3} stopOpacity={active ? '0.09' : '0.04'} />
              <stop offset="100%" stopColor={strokeStops.c3} stopOpacity="0" />
            </radialGradient>

            <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Soft ambient radial aura behind dial */}
          <circle cx={CX} cy={CY} r={RADIUS + 20} fill={`url(#${haloId})`} />

          {/* Recessed outer bezel hairline */}
          <path
            d={outerBezelPath}
            fill="none"
            stroke="var(--border)"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeDasharray="3 5"
            opacity="0.7"
          />

          {/* Delicate inner dashed depth ring */}
          <path
            d={innerRingPath}
            fill="none"
            stroke="var(--border)"
            strokeWidth="1"
            opacity="0.38"
          />

          {/* Base track groove */}
          <path
            d={fullArcPath}
            fill="none"
            stroke="var(--track-stroke)"
            strokeWidth="13"
            strokeLinecap="round"
            pathLength={100}
          />

          {/* Subtle recessed dark inner track shadow line */}
          <path
            d={fullArcPath}
            fill="none"
            stroke="rgba(0,0,0,0.16)"
            strokeWidth="7"
            strokeLinecap="round"
            pathLength={100}
          />

          {/* Radial tick marks (lit dynamically up to current speed) */}
          {ticks.map((t, i) => {
            const isLit = hasProgress && t.frac <= fraction + 0.005;
            return (
              <line
                key={i}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={isLit ? (t.frac < 0.35 ? strokeStops.c1 : t.frac < 0.72 ? strokeStops.c2 : strokeStops.c3) : t.isMajor ? 'var(--border-strong)' : 'var(--track-stroke)'}
                strokeWidth={t.isMajor ? 2.2 : t.isMid ? 1.5 : 1}
                strokeLinecap="round"
                opacity={isLit ? 0.95 : t.isMajor ? 0.85 : 0.55}
                style={{ transition: 'stroke 180ms ease, opacity 180ms ease' }}
              />
            );
          })}

          {/* Scale numerals */}
          {scaleLabels.map((lbl, i) => {
            const isLit = hasProgress && lbl.frac <= fraction + 0.015;
            return (
              <text
                key={i}
                x={lbl.x}
                y={lbl.y}
                textAnchor="middle"
                dominantBaseline="central"
                className={`sg-scale-num${isLit ? ' lit' : ''}`}
              >
                {lbl.text}
              </text>
            );
          })}

          {/* Blurred luminous glow arc underneath active stroke */}
          {hasProgress && (
            <path
              d={fullArcPath}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="15"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={dashValue}
              opacity={active ? 0.58 : 0.38}
              filter={`url(#${glowId})`}
              className="sg-arc-transition"
            />
          )}

          {/* Primary crisp aurora progress arc (guarded so Chromium never draws stray end-cap dot at 0) */}
          {hasProgress && (
            <path
              d={fullArcPath}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="12"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={dashValue}
              className="sg-arc-transition"
            />
          )}

          {/* Delicate inner specular highlight ribbon on active arc */}
          {fraction > 0.015 && (
            <path
              d={fullArcPath}
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={dashValue}
              opacity="0.34"
              className="sg-arc-transition"
            />
          )}

          {/* Sleek riding pointer chevron & glowing beacon dot */}
          <g className="sg-beacon-group">
            <polygon
              points={`${ptrTip.x.toFixed(2)},${ptrTip.y.toFixed(2)} ${ptrLeft.x.toFixed(2)},${ptrLeft.y.toFixed(2)} ${ptrRight.x.toFixed(2)},${ptrRight.y.toFixed(2)}`}
              fill={strokeStops.tip}
              opacity={hasProgress ? 0.92 : 0.45}
            />
            <circle
              cx={tipPos.x}
              cy={tipPos.y}
              r={active ? 10 : 8}
              fill={activeTipColor}
              opacity={hasProgress ? 0.28 : 0.14}
            />
            <circle
              cx={tipPos.x}
              cy={tipPos.y}
              r="4.8"
              fill={strokeStops.tip}
              stroke={activeTipColor}
              strokeWidth="2.4"
            />
          </g>
        </svg>

        {/* Center Digital Readout — strictly value + unit so it never collides with ticks or scale */}
        <div className="sg-readout">
          <span className="sg-value mono">{displayValue}</span>
          <span className="sg-unit" style={{ color: strokeStops.unitColor }}>
            {unit}
          </span>
        </div>
      </div>

      {/* Stage label & progress/peak caption rendered cleanly below the dial */}
      <div className="sg-footer">
        <span className="sg-label">{label}</span>
        {caption && <span className="sg-caption mono">{caption}</span>}
      </div>
    </div>
  );
};
