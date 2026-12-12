import React from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useI18n } from '../i18n';

export interface ToastMessage {
  id: string;
  kind: 'error' | 'success';
  text: string;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toast, onDismiss }) => {
  const { t } = useI18n();
  if (!toast) return null;

  const isError = toast.kind === 'error';
  return (
    <div
      role="status"
      aria-live="polite"
      className="pg-enter fixed right-5 bottom-14 z-50 flex max-w-md items-start gap-3 rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] px-4 py-3 text-[13px] text-[var(--pg-text-primary)] shadow-[var(--pg-shadow-float)]"
    >
      {isError ? (
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pg-danger)]"
          strokeWidth={1.5}
        />
      ) : (
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pg-success)]"
          strokeWidth={1.5}
        />
      )}
      <span className="flex-1 leading-relaxed">{toast.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('common.close')}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]"
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
};
