import React, { useEffect, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { TiltCard } from './TiltCard';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'primary' | 'secondary';
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showIOSGuide]);

  if (isInstalled) return null;

  const btnClass =
    variant === 'primary'
      ? 'btn-primary'
      : variant === 'secondary'
        ? 'btn-secondary'
        : 'btn-ghost-icon';

  const handleInstall = async () => {
    const ok = await install();
    if (ok) onInstalled?.();
  };

  if (isInstallable) {
    return (
      <button type="button" className={btnClass} onClick={handleInstall} aria-label="Install NetSpeed Meter app">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span>{variant === 'compact' ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          className={btnClass}
          onClick={() => setShowIOSGuide(true)}
          aria-label="How to install on iPhone or iPad"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>{variant === 'compact' ? 'Install' : 'Install on iOS'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="iosInstallTitle"
            onClick={() => setShowIOSGuide(false)}
          >
            <TiltCard
              as="div"
              accent="blue"
              maxTilt={4}
              className="modal-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div id="iosInstallTitle" className="modal-title">
                Install on iPhone / iPad
              </div>
              <div className="modal-msg">
                1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
                <br />
                3. Tap <strong>Add</strong> to launch NetSpeed Meter like an app.
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setShowIOSGuide(false)}
                >
                  Got it
                </button>
              </div>
            </TiltCard>
          </div>
        )}
      </>
    );
  }

  return null;
};
