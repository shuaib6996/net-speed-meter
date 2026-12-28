import React, { useEffect, useRef, useState } from 'react';
import { TiltCard } from './TiltCard';
import { AppIcon3D } from './Icon3D';

interface OnboardingOverlayProps {
  onComplete: () => void;
  onSkip: () => void;
}

type PermStatus = 'prompt' | 'granted' | 'denied' | 'unsupported';

function getInitialPermStatus(): PermStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'prompt';
}

export const OnboardingOverlay: React.FC<OnboardingOverlayProps> = ({
  onComplete,
  onSkip,
}) => {
  const [status, setStatus] = useState<PermStatus>(getInitialPermStatus);
  const completeTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (completeTimerRef.current) window.clearTimeout(completeTimerRef.current);
    };
  }, []);

  const granted = status === 'granted';

  const handleRequestNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setStatus('unsupported');
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        setStatus('granted');
        completeTimerRef.current = window.setTimeout(() => onComplete(), 350);
        return;
      }
      if (permission === 'denied') {
        setStatus('denied');
        return;
      }
      setStatus('prompt');
    } catch {
      setStatus('unsupported');
    }
  };

  const statusText =
    status === 'granted'
      ? 'Granted'
      : status === 'denied'
        ? 'Blocked'
        : status === 'unsupported'
          ? 'Unavailable'
          : 'Optional';

  const statusClass =
    status === 'granted'
      ? 'granted'
      : status === 'denied'
        ? 'denied'
        : 'optional';

  return (
    <div className="onboarding-overlay" role="dialog" aria-modal="true" aria-labelledby="onboardTitle">
      <div className="onboarding-backdrop" />
      <TiltCard as="div" accent="violet" maxTilt={5} className="onboarding-card">
        <div className="onboard-head">
          <AppIcon3D size="lg" />
          <h2 id="onboardTitle" className="onboard-title">Welcome to NetSpeed</h2>
          <p className="onboard-sub">
            Measure real-time throughput, track daily data usage, and review past speed tests.
          </p>
        </div>

        <div className="onboard-row">
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="onboard-row-title">
              <span>Speed Alerts</span>
              <span className="meta-sep" aria-hidden="true">·</span>
              <span className={`onboard-status-text ${statusClass}`}>{statusText}</span>
            </div>
            <p className="onboard-row-desc">
              {status === 'denied'
                ? 'Blocked by browser settings. You can continue normally without alerts.'
                : status === 'unsupported'
                  ? 'Notifications are unavailable in this context. You can continue normally.'
                  : 'Optional browser notifications while monitoring connection changes.'}
            </p>
          </div>
          {status === 'prompt' && (
            <button type="button" className="btn-secondary" onClick={handleRequestNotification}>
              Allow
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button type="button" className="btn-primary full-width" onClick={onComplete}>
            {granted ? 'Get Started' : 'Continue to Dashboard'}
          </button>
          <button type="button" className="onboard-skip-link" onClick={onSkip}>
            Skip for now
          </button>
        </div>
      </TiltCard>
    </div>
  );
};
