import React, { useEffect, useRef, useState } from 'react';
import { TiltCard } from './TiltCard';
import { AppIcon3D } from './Icon3D';
import {
  callCheckPermissionStatus,
  callRequestNotificationPermission,
} from '../services/androidBridge';

interface OnboardingOverlayProps {
  nativeNotification?: { needed: boolean; granted: boolean };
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
  nativeNotification,
  onComplete,
  onSkip,
}) => {
  const nativeAndroid = Boolean(nativeNotification);
  const [status, setStatus] = useState<PermStatus>(getInitialPermStatus);
  const [nativeHint, setNativeHint] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const completeTimerRef = useRef<number | undefined>(undefined);
  const fallbackTimerRef = useRef<number | undefined>(undefined);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const autoCompletedRef = useRef(false);

  const granted = nativeAndroid
    ? Boolean(!nativeNotification?.needed || nativeNotification?.granted)
    : status === 'granted';

  const prevNativeGrantedRef = useRef(Boolean(nativeNotification?.granted));
  useEffect(() => {
    const isNowGranted = Boolean(nativeNotification?.granted);
    if (isNowGranted) {
      setNativeHint(null);
      setRequesting(false);
      if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
    }
    if (nativeAndroid && !prevNativeGrantedRef.current && isNowGranted && !autoCompletedRef.current) {
      autoCompletedRef.current = true;
      completeTimerRef.current = window.setTimeout(() => onCompleteRef.current(), 350);
    }
    prevNativeGrantedRef.current = isNowGranted;
    return () => {
      if (completeTimerRef.current) window.clearTimeout(completeTimerRef.current);
      if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
    };
  }, [nativeAndroid, nativeNotification?.granted]);

  const handleRequestNotification = async () => {
    if (nativeAndroid) {
      setNativeHint(null);
      setRequesting(true);
      const called = callRequestNotificationPermission();
      if (!called) {
        setRequesting(false);
        setNativeHint(
          'Permission prompt could not open automatically. Enable Notifications in Android Settings → Apps → NetSpeed, then return here.'
        );
        return;
      }
      if (fallbackTimerRef.current) window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = window.setTimeout(() => {
        setRequesting(false);
        callCheckPermissionStatus();
        setNativeHint(
          'If the popup did not appear, allow Notifications in Android Settings → Apps → NetSpeed → Notifications.'
        );
      }, 1500);
      return;
    }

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
    granted
      ? 'Granted'
      : status === 'denied'
        ? 'Blocked'
        : status === 'unsupported'
          ? 'Unavailable'
          : nativeAndroid
            ? 'Required'
            : 'Optional';

  const statusClass =
    granted
      ? 'granted'
      : status === 'denied'
        ? 'denied'
        : 'optional';

  const requireNotification = Boolean(nativeAndroid && nativeNotification?.needed && !granted);

  return (
    <div className="onboarding-overlay" role="dialog" aria-modal="true" aria-labelledby="onboardTitle">
      <div className="onboarding-backdrop" />
      <TiltCard as="div" accent="violet" maxTilt={0} className="onboarding-card">
        <div className="onboard-head">
          <AppIcon3D size="lg" />
          <h2 id="onboardTitle" className="onboard-title">Welcome to NetSpeed</h2>
          <p className="onboard-sub">
            Measure real-time throughput, track daily data usage, and review past speed tests.
          </p>
        </div>

        <div className="onboard-row">
          <div>
            <div className="onboard-row-title">
              <span>{nativeAndroid ? 'Notification Access' : 'Speed Alerts'}</span>
              <span className="meta-sep" aria-hidden="true">·</span>
              <span className={`onboard-status-text ${statusClass}`}>{statusText}</span>
            </div>
            <p className="onboard-row-desc">
              {nativeAndroid
                ? 'Shows live download & upload speeds in your Android notification bar.'
                : status === 'denied'
                  ? 'Blocked by browser settings. You can continue normally without alerts.'
                  : status === 'unsupported'
                    ? 'Notifications are unavailable in this context. You can continue normally.'
                    : 'Optional browser notifications while monitoring connection changes.'}
            </p>
          </div>
          {(nativeAndroid ? !granted : status === 'prompt') && (
            <button
              type="button"
              className="btn-secondary"
              disabled={requesting}
              onClick={() => void handleRequestNotification()}
            >
              {requesting ? 'Opening...' : 'Allow'}
            </button>
          )}
        </div>

        {nativeAndroid && !granted && nativeHint && (
          <p className="onboard-hint" role="status" aria-live="polite">
            {nativeHint}
          </p>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            className="btn-primary full-width"
            onClick={onComplete}
            disabled={requireNotification}
          >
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
