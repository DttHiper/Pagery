import React, { useState } from 'react';
import { FileDown } from 'lucide-react';
import { useI18n } from '../i18n';
import { ModalDialog } from './ModalDialog';

interface CompressModalProps {
  isOpen: boolean;
  totalPages: number;
  progress: { current: number; total: number } | null;
  onClose: () => void;
  onExport: (quality: number) => void;
}

export const CompressModal: React.FC<CompressModalProps> = ({
  isOpen,
  totalPages,
  progress,
  onClose,
  onExport,
}) => {
  const { t } = useI18n();
  const [quality, setQuality] = useState(0.72);

  const targetDpi = Math.round(96 + ((quality - 0.3) / 0.65) * 84);
  const isExporting = progress !== null;

  const presets: Array<[number, string]> = [
    [0.45, t('compressModal.presetCompact')],
    [0.72, t('compressModal.presetBalanced')],
    [0.9, t('compressModal.presetHigh')],
  ];

  return (
    <ModalDialog
      isOpen={isOpen}
      title={t('compressModal.title')}
      icon={<FileDown className="h-4 w-4" strokeWidth={1.5} />}
      dismissible={!isExporting}
      onClose={onClose}
    >
      <div className="space-y-5 p-6">
        <p className="text-[13px] leading-[1.6] text-[var(--pg-text-secondary)]">
          {t('compressModal.description')}
        </p>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[var(--pg-text-primary)]">
              {t('compressModal.qualityLabel')}
            </span>
            <span
              className="text-[13px] font-medium text-[var(--pg-accent-text)] tabular-nums"
              style={{ fontFamily: 'var(--pg-font-mono)' }}
            >
              {Math.round(quality * 100)}%
            </span>
          </div>

          <input
            type="range"
            min={0.3}
            max={0.95}
            step={0.05}
            disabled={isExporting}
            value={quality}
            aria-label={t('compressModal.qualityLabel')}
            aria-valuetext={`${Math.round(quality * 100)}%`}
            onChange={(e) => setQuality(parseFloat(e.target.value))}
            className="pg-slider"
            style={
              {
                '--attr-min': 0.3,
                '--attr-max': 0.95,
                '--control-value': quality,
              } as React.CSSProperties
            }
          />

          <div className="grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-1">
            {presets.map(([val, label]) => {
              const active = Math.abs(quality - val) < 0.03;
              return (
                <button
                  key={String(val)}
                  type="button"
                  disabled={isExporting}
                  aria-pressed={active}
                  onClick={() => setQuality(val)}
                  className={`h-8 rounded-[6px] text-[12px] font-medium transition-[background-color,color] duration-150 disabled:opacity-40 ${
                    active
                      ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                      : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <p
            className="text-[12px] text-[var(--pg-text-muted)] tabular-nums"
            style={{ fontFamily: 'var(--pg-font-mono)' }}
          >
            {t('compressModal.dpiInfo', { dpi: targetDpi })}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--pg-border)] pt-4">
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-4 text-[13px] font-medium text-[var(--pg-text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-hover)] active:scale-[0.98] disabled:opacity-40"
          >
            {t('compressModal.cancel')}
          </button>
          <button
            type="button"
            disabled={isExporting || totalPages === 0}
            onClick={() => onExport(quality)}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[var(--pg-btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--pg-btn-primary-fg)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-btn-primary-hover)] active:scale-[0.98] disabled:opacity-45"
          >
            <FileDown className="h-4 w-4" strokeWidth={1.5} />
            <span>
              {isExporting
                ? t('compressModal.exporting', {
                    current: progress.current,
                    total: progress.total,
                  })
                : t('compressModal.export')}
            </span>
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
