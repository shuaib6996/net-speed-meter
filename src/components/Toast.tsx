import React from 'react';
import { ToastMessage } from '../types/models';

interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({ toast }) => {
  if (!toast) return null;
  return (
    <div key={toast.id} className={`toast ${toast.type || ''}`} role="status" aria-live="polite">
      {toast.text}
    </div>
  );
};
