import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, ImagePlus, PenLine, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n';
import { openPngDialog } from '../lib/platform';
import type { SavedSignature } from '../types/pdf';
import { ModalDialog } from './ModalDialog';

interface SignatureModalProps {
  isOpen: boolean;
  savedSignatures: SavedSignature[];
  onClose: () => void;
  onSaveAndUse: (name: string, dataUrl: string) => void;
  onUseOnce: (dataUrl: string) => void;
  onSelectSaved: (sig: SavedSignature) => void;
  onDeleteSaved: (id: string) => void;
}

export const SignatureModal: React.FC<SignatureModalProps> = ({
  isOpen,
  savedSignatures,
  onClose,
  onSaveAndUse,
  onUseOnce,
  onSelectSaved,
  onDeleteSaved,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<'draw' | 'upload'>('draw');
  const [name, setName] = useState('');
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [hasStroke, setHasStroke] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  // Reset transient drawing/upload state whenever modal closes or switches tabs
  useEffect(() => {
    if (!isOpen) {
      drawingRef.current = false;
      setHasStroke(false);
      setName('');
      setUploadedUrl(null);
      setTab('draw');
    }
  }, [isOpen]);

  useEffect(() => {
    drawingRef.current = false;
    setHasStroke(false);
  }, [tab]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    drawingRef.current = true;
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const getTrimmedDataUrl = (): string | null => {
    if (tab === 'upload') return uploadedUrl;
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const { width, height } = canvas;
    const imgData = ctx.getImageData(0, 0, width, height).data;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (imgData[(y * width + x) * 4 + 3] > 0) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    const pad = 12;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(width - sx, maxX - minX + pad * 2);
    const sh = Math.min(height - sy, maxY - minY + pad * 2);
    const out = document.createElement('canvas');
    out.width = sw;
    out.height = sh;
    out.getContext('2d')?.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return out.toDataURL('image/png');
  };

  const handleImportPng = async () => {
    const url = await openPngDialog();
    if (url) setUploadedUrl(url);
  };

  const activeDataUrl = tab === 'draw' ? (hasStroke ? 'ready' : null) : uploadedUrl;

  return (
    <ModalDialog
      isOpen={isOpen}
      title={t('signatureModal.title')}
      icon={<PenLine className="h-4 w-4" strokeWidth={1.5} />}
      maxWidthClass="max-w-2xl"
      onClose={onClose}
    >
      <div className="grid gap-6 p-6 md:grid-cols-5">
        {/* Left: Draw or Import */}
        <div className="space-y-4 md:col-span-3">
          <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-1">
            <button
              type="button"
              onClick={() => setTab('draw')}
              aria-pressed={tab === 'draw'}
              className={`h-8 rounded-[6px] text-[12px] font-medium transition-[background-color,color] duration-150 ${
                tab === 'draw'
                  ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                  : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              {t('signatureModal.drawTab')}
            </button>
            <button
              type="button"
              onClick={() => setTab('upload')}
              aria-pressed={tab === 'upload'}
              className={`h-8 rounded-[6px] text-[12px] font-medium transition-[background-color,color] duration-150 ${
                tab === 'upload'
                  ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                  : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              {t('signatureModal.uploadTab')}
            </button>
          </div>

          {tab === 'draw' ? (
            <div>
              <div className="relative overflow-hidden rounded-xl border border-[var(--pg-border-strong)] bg-[#fdfcfa]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-6 bottom-9 left-6 border-b border-dashed border-[#d6d2c8]"
                />
                <canvas
                  ref={canvasRef}
                  width={560}
                  height={220}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="relative block h-44 w-full cursor-crosshair bg-transparent touch-none"
                />
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[12px] text-[var(--pg-text-muted)]">
                  {t('signatureModal.drawHint')}
                </span>
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-[var(--pg-text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]"
                >
                  <Eraser className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{t('signatureModal.clear')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--pg-border-strong)] bg-[var(--pg-raised)]/50 p-4 text-center">
              {uploadedUrl ? (
                <img
                  src={uploadedUrl}
                  alt="Signature preview"
                  className="max-h-28 max-w-full rounded-lg bg-[#fdfcfa] object-contain p-2"
                />
              ) : (
                <p className="max-w-[240px] text-[12px] leading-relaxed text-[var(--pg-text-secondary)]">
                  {t('signatureModal.uploadPrompt')}
                </p>
              )}
              <button
                type="button"
                onClick={handleImportPng}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] px-3.5 text-[13px] font-medium text-[var(--pg-text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-raised)] active:scale-[0.98]"
              >
                <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
                <span>{t('signatureModal.uploadButton')}</span>
              </button>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-[12px] text-[var(--pg-text-muted)]">
              {t('signatureModal.nameLabel')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('signatureModal.namePlaceholder')}
              className="h-9 w-full rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-3 text-[13px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={!activeDataUrl}
              onClick={() => {
                const url = getTrimmedDataUrl();
                if (url) onUseOnce(url);
              }}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-3.5 text-[13px] font-medium text-[var(--pg-text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-hover)] active:scale-[0.98] disabled:opacity-40"
            >
              {t('signatureModal.useOnce')}
            </button>
            <button
              type="button"
              disabled={!activeDataUrl}
              onClick={() => {
                const url = getTrimmedDataUrl();
                if (url) {
                  onSaveAndUse(name.trim() || t('signatureModal.defaultName'), url);
                }
              }}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--pg-btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--pg-btn-primary-fg)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-btn-primary-hover)] active:scale-[0.98] disabled:opacity-40"
            >
              <Check className="h-4 w-4" strokeWidth={1.5} />
              <span>{t('signatureModal.saveAndUse')}</span>
            </button>
          </div>
        </div>

        {/* Right: Saved Signatures */}
        <div className="flex flex-col border-t border-[var(--pg-border)] pt-5 md:col-span-2 md:border-t-0 md:border-l md:pt-0 md:pl-6">
          <h2 className="mb-3 text-[13px] font-medium text-[var(--pg-text-secondary)]">
            {t('signatureModal.savedTitle')}
          </h2>
          <div className="max-h-72 flex-1 space-y-2.5 overflow-y-auto">
            {savedSignatures.length === 0 ? (
              <p className="text-[12px] text-[var(--pg-text-muted)]">
                {t('signatureModal.emptySaved')}
              </p>
            ) : (
              savedSignatures.map((sig) => (
                <div
                  key={sig.id}
                  className="rounded-xl border border-[var(--pg-border)] bg-[var(--pg-raised)] p-2.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="truncate text-[12px] font-medium text-[var(--pg-text-primary)]">
                      {sig.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectSaved(sig)}
                        className="inline-flex h-6 items-center rounded-md bg-[var(--pg-btn-primary-bg)] px-2 text-[11px] font-medium text-[var(--pg-btn-primary-fg)] transition-[background-color] duration-150 hover:bg-[var(--pg-btn-primary-hover)]"
                      >
                        {t('signatureModal.useSaved')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSaved(sig.id)}
                        title={t('signatureModal.deleteSaved')}
                        aria-label={t('signatureModal.deleteSaved')}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-danger-soft)] hover:text-[var(--pg-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                  <img
                    src={sig.dataUrl}
                    alt={sig.name}
                    className="h-12 w-full rounded-md bg-[#fdfcfa] object-contain p-1"
                  />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};
