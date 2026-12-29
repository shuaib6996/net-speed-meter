import { SpeedTestResult, SpeedUnit } from '../types/models';
import { formatSpeedWithUnit, getGrade } from './formatters';
import { evaluateReadiness } from './speedInsights';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a crisp, branded 1080×608 colorful PNG speed test proof card entirely client-side.
 */
export function renderResultShareCardDataUrl(
  result: SpeedTestResult,
  displayUnit: SpeedUnit
): string {
  const W = 1080;
  const H = 608;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Aurora obsidian background
  ctx.fillStyle = '#07081a';
  ctx.fillRect(0, 0, W, H);

  const glow1 = ctx.createRadialGradient(180, 100, 20, 180, 100, 480);
  glow1.addColorStop(0, 'rgba(16, 240, 180, 0.28)');
  glow1.addColorStop(1, 'transparent');
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(900, 120, 20, 900, 120, 520);
  glow2.addColorStop(0, 'rgba(168, 85, 247, 0.30)');
  glow2.addColorStop(1, 'transparent');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  const glow3 = ctx.createRadialGradient(540, 560, 20, 540, 560, 460);
  glow3.addColorStop(0, 'rgba(56, 189, 248, 0.24)');
  glow3.addColorStop(1, 'transparent');
  ctx.fillStyle = glow3;
  ctx.fillRect(0, 0, W, H);

  // Outer card frame
  drawRoundedRect(ctx, 36, 36, W - 72, H - 72, 32);
  ctx.fillStyle = 'rgba(17, 20, 48, 0.78)';
  ctx.fill();
  const borderGrad = ctx.createLinearGradient(36, 36, W - 36, H - 36);
  borderGrad.addColorStop(0, 'rgba(16, 240, 180, 0.65)');
  borderGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.55)');
  borderGrad.addColorStop(1, 'rgba(168, 85, 247, 0.65)');
  ctx.lineWidth = 2;
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  // Header brand wordmark + timestamp
  const brandGrad = ctx.createLinearGradient(84, 70, 320, 70);
  brandGrad.addColorStop(0, '#2dd4bf');
  brandGrad.addColorStop(0.55, '#38bdf8');
  brandGrad.addColorStop(1, '#a855f7');
  ctx.fillStyle = brandGrad;
  ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('NetSpeed Meter', 84, 114);

  const grade = getGrade(
    result.downloadResult,
    result.pingScore,
    result.jitter || 0,
    result.packetLoss || 0
  );
  const dateObj = new Date(result.timestamp || Date.now());
  const dateLabel = `${dateObj.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })} · ${dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;

  ctx.fillStyle = '#9aa8cc';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(dateLabel, W - 84, 108, 460);

  if (result.isSimulated) {
    ctx.fillStyle = '#fbbf24';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('SIMULATED RESULT', W - 84, 140, 460);
  } else {
    ctx.fillStyle =
      grade.label === 'Excellent'
        ? '#10f0b4'
        : grade.label === 'Good'
          ? '#38bdf8'
          : grade.label === 'Fair'
            ? '#fbbf24'
            : '#fb7185';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${grade.label} Connection`, W - 84, 140, 460);
  }

  // Hairline divider
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(84, 164);
  ctx.lineTo(W - 84, 164);
  ctx.stroke();

  // Primary metrics row
  const dlFmt = formatSpeedWithUnit(result.downloadResult * 1000, displayUnit);
  const ulFmt = formatSpeedWithUnit(result.uploadResult * 1000, displayUnit);

  const metrics = [
    {
      label: 'DOWNLOAD',
      value: dlFmt.value,
      unit: dlFmt.unit,
      color: '#2dd4bf',
      x: 84,
    },
    {
      label: 'UPLOAD',
      value: result.uploadResult > 0 ? ulFmt.value : '--',
      unit: result.uploadResult > 0 ? ulFmt.unit : 'N/A',
      color: '#f472b6',
      x: 410,
    },
    {
      label: 'PING / JITTER',
      value: `${result.pingScore}`,
      unit: `ms · ${(result.jitter || 0).toFixed(1)} jitter`,
      color: '#38bdf8',
      x: 720,
    },
  ];

  metrics.forEach((m) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9aa8cc';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(m.label, m.x, 224);

    ctx.fillStyle = m.color;
    ctx.font = '700 76px "JetBrains Mono", monospace';
    ctx.fillText(m.value, m.x, 304, 285);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillText(m.unit, m.x, 338, 285);
  });

  // Readiness strip
  const readiness = evaluateReadiness(
    result.downloadResult,
    result.uploadResult,
    result.pingScore,
    result.jitter || 0,
    result.packetLoss || 0
  );
  const cardY = 382;
  const colW = (W - 168 - 36) / 4;

  readiness.forEach((r, idx) => {
    const cx = 84 + idx * (colW + 12);
    drawRoundedRect(ctx, cx, cardY, colW, 92, 16);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#9aa8cc';
    ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(r.title, cx + 16, cardY + 34, colW - 32);

    ctx.fillStyle =
      r.level === 'great'
        ? '#10f0b4'
        : r.level === 'good'
          ? '#38bdf8'
          : r.level === 'fair'
            ? '#fbbf24'
            : '#fb7185';
    ctx.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(r.status, cx + 16, cardY + 68, colW - 32);
  });

  // Footer provider metadata
  ctx.fillStyle = '#9aa8cc';
  ctx.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(
    `${result.ispName || 'Unknown ISP'}  ·  ${result.connectionType || 'Unknown'}  ·  Server: ${
      result.serverLocation || 'Edge'
    }`,
    84,
    524,
    W - 310
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748b';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText(`Loss ${(result.packetLoss || 0).toFixed(1)}%`, W - 84, 524);

  return canvas.toDataURL('image/png');
}

export async function dataUrlToPngFile(dataUrl: string, filename: string): Promise<File | null> {
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], filename, { type: 'image/png' });
  } catch {
    return null;
  }
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
