import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { useI18n } from '../i18n';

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

  if (!isOpen) return null;

  const targetDpi = Math.round(96 + ((quality - 0.3) / 0.65) * 84);
  const isExporting = progress !== null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t('compressModal.title')}
          </h2>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 disabled:opacity-40 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t('compressModal.description')}
          </p>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {t('compressModal.qualityLabel')}
              </span>
              <span className="font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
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
              onChange={(e) => setQuality(parseFloat(e.target.value))}
              className="w-full accent-indigo-600"
            />
            <div className="mt-2 flex gap-1.5">
              {[
                [0.45, t('compressModal.presetCompact')],
                [0.72, t('compressModal.presetBalanced')],
                [0.9, t('compressModal.presetHigh')],
              ].map(([val, label]) => (
                <button
                  key={String(val)}
                  type="button"
                  disabled={isExporting}
                  onClick={() => setQuality(val as number)}
                  className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                    Math.abs(quality - (val as number)) < 0.03
                      ? 'border-indigo-500 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                      : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              {t('compressModal.dpiInfo', { dpi: targetDpi })}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3.5 dark:border-zinc-800">
            <button
              type="button"
              disabled={isExporting}
              onClick={onClose}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {t('compressModal.cancel')}
            </button>
            <button
              type="button"
              disabled={isExporting || totalPages === 0}
              onClick={() => onExport(quality)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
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
      </div>
    </div>
  );
};
