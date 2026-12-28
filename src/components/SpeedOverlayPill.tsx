import React, { useEffect, useRef, useState } from 'react';
import { LiveSpeedState } from '../types/models';
import { convertToKbps, formatSpeedWithUnit } from '../utils/formatters';

interface SpeedOverlayPillProps {
  liveSpeed: LiveSpeedState;
  displayUnit: LiveSpeedState['unit'];
}

export const SpeedOverlayPill: React.FC<SpeedOverlayPillProps> = ({ liveSpeed, displayUnit }) => {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);

  const dlKbps = convertToKbps(liveSpeed.downloadSpeed, liveSpeed.unit);
  const ulKbps = convertToKbps(liveSpeed.uploadSpeed, liveSpeed.unit);
  const dl = formatSpeedWithUnit(dlKbps, displayUnit);
  const ul = formatSpeedWithUnit(ulKbps, displayUnit);

  const clampPosition = (rawX: number, rawY: number) => {
    const el = pillRef.current;
    const width = el?.offsetWidth || 156;
    const height = el?.offsetHeight || 34;
    const minTop = window.innerWidth < 1024 ? 62 : 12;
    const bottomReserve = window.innerWidth < 1024 ? 68 : 12;
    const maxX = Math.max(8, window.innerWidth - width - 8);
    const maxY = Math.max(minTop, window.innerHeight - height - bottomReserve);
    return {
      x: Math.max(8, Math.min(maxX, rawX)),
      y: Math.max(minTop, Math.min(maxY, rawY)),
    };
  };

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => (prev ? clampPosition(prev.x, prev.y) : prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dragOffsetRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture isn't supported for this event
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOffsetRef.current) return;
    setPos(clampPosition(e.clientX - dragOffsetRef.current.dx, e.clientY - dragOffsetRef.current.dy));
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    dragOffsetRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore already released capture
      }
    }
  };

  return (
    <div
      ref={pillRef}
      className="speed-overlay-pill"
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px`, right: 'auto' } : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      title="Drag to reposition floating speed indicator"
    >
      <span className="speed-overlay-dl">
        ↓ {dl.value} {dl.unit}
      </span>
      <span className="speed-overlay-ul">
        ↑ {ul.value} {ul.unit}
      </span>
    </div>
  );
};
