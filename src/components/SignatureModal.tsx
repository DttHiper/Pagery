import React, { useRef, useState } from 'react';
import { Check, Eraser, ImagePlus, Trash2, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { openPngDialog } from '../lib/platform';
import type { SavedSignature } from '../types/pdf';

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

  if (!isOpen) return null;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t('signatureModal.title')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-5 p-5 md:grid-cols-5">
          {/* Left: Draw or Import */}
          <div className="space-y-3 md:col-span-3">
            <div className="flex gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setTab('draw')}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                  tab === 'draw'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {t('signatureModal.drawTab')}
              </button>
              <button
                type="button"
                onClick={() => setTab('upload')}
                className={`flex-1 rounded-md py-1.5 text-xs font-medium transition ${
                  tab === 'upload'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {t('signatureModal.uploadTab')}
              </button>
            </div>

            {tab === 'draw' ? (
              <div>
                <canvas
                  ref={canvasRef}
                  width={560}
                  height={220}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="h-44 w-full cursor-crosshair rounded-xl border border-zinc-300 bg-white touch-none dark:border-zinc-700"
                />
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t('signatureModal.drawHint')}
                  </span>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <Eraser className="h-3 w-3" />
                    <span>{t('signatureModal.clear')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex h-48 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4 text-center dark:border-zinc-700 dark:bg-zinc-950/60">
                {uploadedUrl ? (
                  <img
                    src={uploadedUrl}
                    alt="Signature preview"
                    className="max-h-28 max-w-full rounded bg-white p-2 object-contain"
                  />
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {t('signatureModal.uploadPrompt')}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleImportPng}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{t('signatureModal.uploadButton')}</span>
                </button>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t('signatureModal.nameLabel')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('signatureModal.namePlaceholder')}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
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
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" />
                <span>{t('signatureModal.saveAndUse')}</span>
              </button>
            </div>
          </div>

          {/* Right: Saved Signatures */}
          <div className="flex flex-col border-t border-zinc-200 pt-4 md:col-span-2 md:border-t-0 md:border-l md:pt-0 md:pl-5 dark:border-zinc-800">
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {t('signatureModal.savedTitle')}
            </h3>
            <div className="flex-1 space-y-2 overflow-y-auto max-h-72">
              {savedSignatures.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('signatureModal.emptySaved')}
                </p>
              ) : (
                savedSignatures.map((sig) => (
                  <div
                    key={sig.id}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                        {sig.name}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectSaved(sig)}
                          className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-500"
                        >
                          {t('signatureModal.useSaved')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSaved(sig.id)}
                          title={t('signatureModal.deleteSaved')}
                          className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <img
                      src={sig.dataUrl}
                      alt={sig.name}
                      className="h-12 w-full rounded bg-white p-1 object-contain"
                    />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
