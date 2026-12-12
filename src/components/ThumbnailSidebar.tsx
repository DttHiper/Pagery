import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Copy,
  FileOutput,
  FilePlus2,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { PageEntry } from '../types/pdf';
import { normalizeRotation } from '../lib/pdfCoordinates';
import { enforceSmoothCanvasContext } from '../lib/pdfViewer';

interface ThumbnailItemProps {
  page: PageEntry;
  index: number;
  proxy: PDFDocumentProxy | undefined;
  isActive: boolean;
  isChecked: boolean;
  canDelete: boolean;
  onSelect: () => void;
  onToggleCheck: () => void;
  onRotate: (delta: 90 | 270) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDragStart: (idx: number) => void;
  onDragOver: (e: React.DragEvent, idx: number) => void;
  onDrop: (idx: number) => void;
  onDragEnd: () => void;
  isDropTarget: boolean;
}

const ThumbnailItem: React.FC<ThumbnailItemProps> = ({
  page,
  index,
  proxy,
  isActive,
  isChecked,
  canDelete,
  onSelect,
  onToggleCheck,
  onRotate,
  onDuplicate,
  onDelete,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  isDropTarget,
}) => {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const effRot = normalizeRotation(page.originalRotation + page.extraRotation);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderThumb() {
      if (!proxy || !canvasRef.current) return;
      try {
        const pdfPage = await proxy.getPage(page.sourcePageIndex + 1);
        if (cancelled || !canvasRef.current) return;
        const baseViewport = pdfPage.getViewport({ scale: 1, rotation: effRot });
        const targetWidth = 152;
        const scale = targetWidth / baseViewport.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = pdfPage.getViewport({ scale: scale * dpr, rotation: effRot });
        const canvas = canvasRef.current;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        canvas.style.width = `${targetWidth}px`;
        canvas.style.height = `${Math.round(baseViewport.height * scale)}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        enforceSmoothCanvasContext(ctx);
        renderTask = pdfPage.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch {
        // ignore cancelled render tasks
      }
    }

    renderThumb();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [proxy, page.sourcePageIndex, effRot]);

  return (
    <div
      draggable
      onDragStart={() => onDragStart(index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={() => onDrop(index)}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      className={`group relative flex cursor-pointer flex-col items-center rounded-xl border p-2.5 transition-[background-color,border-color,box-shadow] duration-150 ${
        isDropTarget
          ? 'border-[var(--pg-accent)] bg-[var(--pg-surface)] ring-2 ring-[var(--pg-accent)]'
          : isActive
            ? 'border-[var(--pg-accent)] bg-[var(--pg-surface)]'
            : 'border-[var(--pg-border)] bg-[var(--pg-surface)]/50 hover:border-[var(--pg-border-strong)] hover:bg-[var(--pg-surface)]'
      }`}
    >
      <div className="mb-2 flex w-full items-center justify-between gap-2">
        <label
          onClick={(e) => e.stopPropagation()}
          className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--pg-text-secondary)] tabular-nums"
          style={{ fontFamily: 'var(--pg-font-mono)' }}
        >
          <input
            type="checkbox"
            checked={isChecked}
            onChange={onToggleCheck}
            className="h-3.5 w-3.5 cursor-pointer rounded border-[var(--pg-border-strong)]"
          />
          <span className={isActive ? 'font-medium text-[var(--pg-text-primary)]' : ''}>
            {index + 1}
          </span>
        </label>

        <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100">
          <button
            type="button"
            title={t('sidebar.rotateLeft')}
            aria-label={t('sidebar.rotateLeft')}
            onClick={(e) => {
              e.stopPropagation();
              onRotate(270);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            title={t('sidebar.rotateRight')}
            aria-label={t('sidebar.rotateRight')}
            onClick={(e) => {
              e.stopPropagation();
              onRotate(90);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]"
          >
            <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            title={t('sidebar.duplicate')}
            aria-label={t('sidebar.duplicate')}
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            disabled={!canDelete}
            title={t('sidebar.delete')}
            aria-label={t('sidebar.delete')}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-danger-soft)] hover:text-[var(--pg-danger)] disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="rounded-[6px] border border-black/10 bg-white dark:border-white/10"
      />
    </div>
  );
};

interface ThumbnailSidebarProps {
  pages: PageEntry[];
  proxies: Record<string, PDFDocumentProxy>;
  activePageId: string | null;
  selectedPageIds: string[];
  onSelectPage: (pageId: string) => void;
  onTogglePageCheck: (pageId: string) => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRotatePage: (pageId: string, delta: 90 | 270) => void;
  onDuplicatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onExtractSelected: () => void;
  onMergePdf: () => void;
}

export const ThumbnailSidebar: React.FC<ThumbnailSidebarProps> = ({
  pages,
  proxies,
  activePageId,
  selectedPageIds,
  onSelectPage,
  onTogglePageCheck,
  onReorder,
  onRotatePage,
  onDuplicatePage,
  onDeletePage,
  onExtractSelected,
  onMergePdf,
}) => {
  const { t } = useI18n();
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dropIdx, setDropIdx] = useState<number | null>(null);

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-[var(--pg-border)] bg-[var(--pg-shell)] select-none">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--pg-border)] px-4">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-[var(--pg-text-primary)]">
            {t('sidebar.title')}
          </span>
          <span
            className="text-[12px] text-[var(--pg-text-muted)] tabular-nums"
            style={{ fontFamily: 'var(--pg-font-mono)' }}
          >
            {pages.length}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onMergePdf}
            title={t('sidebar.merge')}
            aria-label={t('sidebar.merge')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]"
          >
            <FilePlus2 className="h-4 w-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            disabled={selectedPageIds.length === 0}
            onClick={onExtractSelected}
            title={t('sidebar.extract', { count: selectedPageIds.length })}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium tabular-nums transition-[background-color,color] duration-150 disabled:cursor-not-allowed disabled:opacity-35 ${
              selectedPageIds.length > 0
                ? 'bg-[var(--pg-accent)] text-[var(--pg-accent-fg)] hover:bg-[var(--pg-accent-hover)]'
                : 'bg-[var(--pg-raised)] text-[var(--pg-text-muted)]'
            }`}
            style={{ fontFamily: 'var(--pg-font-mono)' }}
          >
            <FileOutput className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{selectedPageIds.length}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {pages.map((page, index) => (
          <ThumbnailItem
            key={page.id}
            page={page}
            index={index}
            proxy={proxies[page.sourceId]}
            isActive={page.id === activePageId}
            isChecked={selectedPageIds.includes(page.id)}
            canDelete={pages.length > 1}
            onSelect={() => onSelectPage(page.id)}
            onToggleCheck={() => onTogglePageCheck(page.id)}
            onRotate={(delta) => onRotatePage(page.id, delta)}
            onDuplicate={() => onDuplicatePage(page.id)}
            onDelete={() => onDeletePage(page.id)}
            onDragStart={(idx) => setDragIdx(idx)}
            onDragOver={(e, idx) => {
              e.preventDefault();
              if (dropIdx !== idx) setDropIdx(idx);
            }}
            onDrop={(idx) => {
              if (dragIdx !== null && dragIdx !== idx) {
                onReorder(dragIdx, idx);
              }
              setDragIdx(null);
              setDropIdx(null);
            }}
            onDragEnd={() => {
              setDragIdx(null);
              setDropIdx(null);
            }}
            isDropTarget={dropIdx === index && dragIdx !== index}
          />
        ))}
      </div>

      <div className="flex h-9 shrink-0 items-center border-t border-[var(--pg-border)] px-4 text-[12px] text-[var(--pg-text-muted)]">
        {t('sidebar.dragHint')}
      </div>
    </aside>
  );
};
