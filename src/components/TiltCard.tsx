import React, { useEffect, useRef } from 'react';

export type CardAccent = 'teal' | 'violet' | 'blue' | 'amber' | 'rose' | 'emerald';

interface TiltCardProps extends React.HTMLAttributes<HTMLElement> {
  accent?: CardAccent;
  maxTilt?: number;
  as?: 'section' | 'div' | 'article';
  children: React.ReactNode;
}

/**
 * 60fps ref-driven 3D interactive card with dynamic specular glare.
 * Works with both desktop hover and Samsung F62 touch interactions
 * without triggering React re-renders or blocking vertical scrolling.
 */
export const TiltCard: React.FC<TiltCardProps> = ({
  accent = 'teal',
  maxTilt = 6,
  as = 'section',
  className = '',
  style,
  children,
  ...rest
}) => {
  const elRef = useRef<HTMLElement | null>(null);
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

  const applyTilt = (clientX: number, clientY: number, isPressed: boolean) => {
    const el = elRef.current;
    if (!el || reducedMotionRef.current) return;

    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const relX = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const relY = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));

      const rotateY = (relX - 0.5) * 2 * maxTilt;
      const rotateX = (0.5 - relY) * 2 * maxTilt;
      const scale = isPressed ? 0.992 : 1.012;

      el.style.setProperty('--glare-x', `${(relX * 100).toFixed(1)}%`);
      el.style.setProperty('--glare-y', `${(relY * 100).toFixed(1)}%`);
      el.style.setProperty('--glare-opacity', '1');
      el.style.transform = `perspective(950px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale3d(${scale}, ${scale}, 1)`;
    });
  };

  const resetTilt = () => {
    const el = elRef.current;
    if (!el) return;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    el.style.setProperty('--glare-opacity', '0');
    el.style.transform = 'perspective(950px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' || e.buttons > 0) {
      applyTilt(e.clientX, e.clientY, e.buttons > 0);
    }
    rest.onPointerMove?.(e);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    applyTilt(e.clientX, e.clientY, true);
    rest.onPointerDown?.(e);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') {
      applyTilt(e.clientX, e.clientY, false);
    } else {
      resetTilt();
    }
    rest.onPointerUp?.(e);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    resetTilt();
    rest.onPointerLeave?.(e);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLElement>) => {
    resetTilt();
    rest.onPointerCancel?.(e);
  };

  const Component = as;
  return (
    <Component
      ref={elRef as never}
      {...rest}
      className={`card tilt-card accent-${accent} ${className}`.trim()}
      style={style}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onPointerCancel={handlePointerCancel}
    >
      <span className="tilt-glare" aria-hidden="true" />
      <div className="tilt-card-body">{children}</div>
    </Component>
  );
};
