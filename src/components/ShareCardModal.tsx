import React, { useEffect, useMemo } from 'react';
import { SpeedTestResult, SpeedUnit } from '../types/models';
import {
  dataUrlToPngFile,
  downloadDataUrl,
  renderResultShareCardDataUrl,
} from '../utils/shareCard';
import { shareNativeFile } from '../services/androidBridge';
import { getTodayKey } from '../utils/formatters';
import { TiltCard } from './TiltCard';

interface ShareCardModalProps {
  open: boolean;
  result: SpeedTestResult | null;
  displayUnit: SpeedUnit;
  onClose: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  open,
  result,
  displayUnit,
  onClose,
  onNotify,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const dataUrl = useMemo(() => {
    if (!open || !result) return '';
    return renderResultShareCardDataUrl(result, displayUnit);
  }, [open, result, displayUnit]);

  if (!open || !result || !dataUrl) return null;

  const stamp = getTodayKey(new Date(result.timestamp || Date.now()));
  const filename = `netspeed-result-${stamp}.png`;

  const handleDownload = () => {
    if (shareNativeFile(filename, dataUrl, 'image/png', true)) {
      onNotify('Opening Android share sheet', 'success');
      return;
    }
    downloadDataUrl(dataUrl, filename);
    onNotify('Speed card image downloaded', 'success');
  };

  const handleNativeShare = async () => {
    if (shareNativeFile(filename, dataUrl, 'image/png', true)) {
      onNotify('Opening Android share sheet', 'success');
      return;
    }
    const file = await dataUrlToPngFile(dataUrl, filename);
    if (
      file &&
      typeof navigator !== 'undefined' &&
      navigator.share &&
      (!navigator.canShare || navigator.canShare({ files: [file] }))
    ) {
      try {
        await navigator.share({
          title: 'NetSpeed Meter Result',
          text: `Download: ${result.downloadResult.toFixed(1)} Mbps | Upload: ${result.uploadResult.toFixed(1)} Mbps | Ping: ${result.pingScore} ms`,
          files: [file],
        });
        onNotify('Shared speed card', 'success');
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    handleDownload();
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shareCardTitle"
      onClick={onClose}
    >
      <TiltCard
        as="div"
        accent="teal"
        maxTilt={3.5}
        className="share-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="share-modal-head">
          <div className="share-modal-head-text">
            <h3 id="shareCardTitle" className="modal-title" style={{ marginBottom: 3 }}>
              Share Result Card
            </h3>
            <p className="share-modal-subtitle">
              PNG proof image · ready for WhatsApp or support
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close share preview"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="share-preview-frame">
          <img
            src={dataUrl}
            alt="NetSpeed Meter speed test result card"
            referrerPolicy="no-referrer"
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={handleDownload}>
            Download PNG
          </button>
          <button type="button" className="btn-primary" onClick={() => void handleNativeShare()}>
            Share Image
          </button>
        </div>
      </TiltCard>
    </div>
  );
};
