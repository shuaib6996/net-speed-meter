import React, { useEffect, useRef } from 'react';
import appIconImg from '../assets/images/netspeed_icon_v2_1798479765460.jpg';
import { CardAccent } from './TiltCard';

interface TiltHookResult {
  ref: React.RefObject<HTMLElement | null>;
  handlers: {
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => void;
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) => void;
  };
}

function useIcon3DTilt(maxTilt: number, hoverScale: number): TiltHookResult {
  const ref = useRef<HTMLElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      reducedMotionRef.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const applyTilt = (clientX: number, clientY: number, pressed: boolean) => {
    const el = ref.current;
    if (!el || reducedMotionRef.current) return;

    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const relY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const rotateY = (relX - 0.5) * 2 * maxTilt;
      const rotateX = (0.5 - relY) * 2 * maxTilt;
      const scale = pressed ? 0.94 : hoverScale;

      el.style.setProperty('--ix', `${(relX * 100).toFixed(1)}%`);
      el.style.setProperty('--iy', `${(relY * 100).toFixed(1)}%`);
      el.style.setProperty('--ig', '1');
      el.style.transform = `perspective(520px) rotateX(${rotateX.toFixed(1)}deg) rotateY(${rotateY.toFixed(1)}deg) scale3d(${scale}, ${scale}, 1)`;
    });
  };

  const resetTilt = () => {
    const el = ref.current;
    if (!el) return;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    el.style.setProperty('--ig', '0');
    el.style.transform = 'perspective(520px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
  };

  return {
    ref,
    handlers: {
      onPointerMove: (e) => {
        if (e.pointerType === 'mouse' || e.buttons > 0) {
          applyTilt(e.clientX, e.clientY, e.buttons > 0);
        }
      },
      onPointerDown: (e) => applyTilt(e.clientX, e.clientY, true),
      onPointerUp: (e) => {
        if (e.pointerType === 'mouse') applyTilt(e.clientX, e.clientY, false);
        else resetTilt();
      },
      onPointerLeave: resetTilt,
      onPointerCancel: resetTilt,
    },
  };
}

interface AppIcon3DProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Interactive 3D brand app icon using the generated NetSpeed squircle artwork.
 * Responds to both mouse hover and touch gestures with perspective tilt and specular sheen.
 */
export const AppIcon3D: React.FC<AppIcon3DProps> = ({ size = 'sm', className = '' }) => {
  const { ref, handlers } = useIcon3DTilt(size === 'lg' ? 18 : 16, size === 'lg' ? 1.07 : 1.12);

  return (
    <span
      ref={ref as React.RefObject<HTMLSpanElement>}
      className={`app-icon-3d app-icon-3d-${size} ${className}`.trim()}
      {...handlers}
      aria-hidden="true"
    >
      <img
        src={appIconImg}
        alt="NetSpeed Meter"
        referrerPolicy="no-referrer"
        draggable={false}
      />
      <span className="icon-3d-glare" aria-hidden="true" />
    </span>
  );
};

interface Icon3DBadgeProps {
  accent?: CardAccent;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  active?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Tactile 3D interactive squircle badge for navigation, card headers, and empty states.
 */
export const Icon3DBadge: React.FC<Icon3DBadgeProps> = ({
  accent = 'teal',
  size = 'sm',
  active = false,
  className = '',
  children,
}) => {
  const { ref, handlers } = useIcon3DTilt(18, 1.12);

  return (
    <span
      ref={ref as React.RefObject<HTMLSpanElement>}
      className={`icon-3d-badge icon-3d-${size} accent-${accent}${active ? ' active' : ''} ${className}`.trim()}
      {...handlers}
      aria-hidden="true"
    >
      <span className="icon-3d-inner">{children}</span>
      <span className="icon-3d-glare" aria-hidden="true" />
    </span>
  );
};
