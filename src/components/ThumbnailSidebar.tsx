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
        const targetWidth = 140;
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
      onClick={onSelect}
      className={`group relative flex cursor-pointer flex-col items-center rounded-lg border p-2 transition ${
        isDropTarget
          ? 'border-indigo-500 ring-2 ring-indigo-500/40'
          : isActive
            ? 'border-indigo-500 bg-indigo-500/10'
            : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700'
      }`}
    >
      <div className="mb-1.5 flex w-full items-center justify-between">
        <label
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
        >
          <input
            type="checkbox"
            checked={isChecked}
            onChange={onToggleCheck}
            className="h-3.5 w-3.5 rounded border-zinc-300 accent-indigo-600 dark:border-zinc-700"
          />
          <span>{index + 1}</span>
        </label>

        <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
          <button
            type="button"
            title={t('sidebar.rotateLeft')}
            onClick={(e) => {
              e.stopPropagation();
              onRotate(270);
            }}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            title={t('sidebar.rotateRight')}
            onClick={(e) => {
              e.stopPropagation();
              onRotate(90);
            }}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <RotateCw className="h-3 w-3" />
          </button>
          <button
            type="button"
            title={t('sidebar.duplicate')}
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate();
            }}
            className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={!canDelete}
            title={t('sidebar.delete')}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="rounded p-1 text-rose-500 hover:bg-rose-500/10 disabled:opacity-30"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        className="rounded border border-zinc-200 bg-white shadow-sm dark:border-zinc-700"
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
    <aside className="flex w-56 shrink-0 flex-col border-r border-zinc-200 bg-zinc-100/70 dark:border-zinc-800 dark:bg-zinc-900/70">
      <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {t('sidebar.title')} ({pages.length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onMergePdf}
            title={t('sidebar.merge')}
            className="rounded p-1 text-zinc-600 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={selectedPageIds.length === 0}
            onClick={onExtractSelected}
            title={t('sidebar.extract', { count: selectedPageIds.length })}
            className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileOutput className="h-3 w-3" />
            <span>{selectedPageIds.length}</span>
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-2.5">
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
            isDropTarget={dropIdx === index && dragIdx !== index}
          />
        ))}
      </div>

      <div className="border-t border-zinc-200 px-3 py-1.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
        {t('sidebar.dragHint')}
      </div>
    </aside>
  );
};
