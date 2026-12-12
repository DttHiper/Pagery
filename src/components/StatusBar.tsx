import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  MoveHorizontal,
  Plus,
  Scan,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { ToolType, ZoomMode } from '../types/pdf';

interface StatusBarProps {
  activeTool: ToolType;
  currentPage: number;
  totalPages: number;
  zoom: number;
  zoomMode: ZoomMode;
  onPrevPage: () => void;
  onNextPage: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetZoom: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
}

const TOOL_SHORTCUT: Record<ToolType, string> = {
  select: 'V',
  smartText: 'E',
  text: 'T',
  highlight: 'H',
  rect: 'R',
  line: 'R',
  arrow: 'R',
  whiteout: 'R',
  draw: 'P',
  signature: 'S',
};

function toolHintKey(tool: ToolType): string {
  switch (tool) {
    case 'select':
      return 'status.selectHint';
    case 'text':
      return 'status.textHint';
    case 'smartText':
      return 'status.smartTextHint';
    case 'highlight':
      return 'status.highlightHint';
    case 'draw':
      return 'status.drawHint';
    case 'signature':
      return 'status.signatureHint';
    default:
      return 'status.shapeHint';
  }
}

export const StatusBar: React.FC<StatusBarProps> = ({
  activeTool,
  currentPage,
  totalPages,
  zoom,
  zoomMode,
  onPrevPage,
  onNextPage,
  onZoomOut,
  onZoomIn,
  onResetZoom,
  onFitWidth,
  onFitPage,
}) => {
  const { t } = useI18n();

  return (
    <footer className="grid h-10 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-t border-[var(--pg-border)] bg-[var(--pg-header)] px-4 select-none">
      {/* Left: Active tool & contextual hint */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-[12px] font-medium text-[var(--pg-text-primary)]">
          {t(`tools.${activeTool}`)}
        </span>
        <kbd className="pg-kbd">{TOOL_SHORTCUT[activeTool]}</kbd>
        <span className="hidden truncate text-[12px] text-[var(--pg-text-muted)] lg:inline">
          {t(toolHintKey(activeTool))}
        </span>
      </div>

      {/* Center: Page navigation */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={onPrevPage}
          title={t('toolbar.prevPage')}
          aria-label={t('toolbar.prevPage')}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
        </button>
        <span
          className="min-w-[84px] text-center text-[12px] text-[var(--pg-text-secondary)] tabular-nums"
          style={{ fontFamily: 'var(--pg-font-mono)' }}
        >
          {t('toolbar.pageOf', { current: currentPage, total: totalPages })}
        </span>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={onNextPage}
          title={t('toolbar.nextPage')}
          aria-label={t('toolbar.nextPage')}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      {/* Right: Fit modes & Zoom */}
      <div className="flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onFitWidth}
          title={t('toolbar.fitWidth')}
          aria-label={t('toolbar.fitWidth')}
          aria-pressed={zoomMode === 'fitWidth'}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-[background-color,color] duration-150 ${
            zoomMode === 'fitWidth'
              ? 'bg-[var(--pg-active-row)] text-[var(--pg-text-primary)]'
              : 'text-[var(--pg-text-muted)] hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]'
          }`}
        >
          <MoveHorizontal className="h-4 w-4" strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={onFitPage}
          title={t('toolbar.fitPage')}
          aria-label={t('toolbar.fitPage')}
          aria-pressed={zoomMode === 'fitPage'}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-[background-color,color] duration-150 ${
            zoomMode === 'fitPage'
              ? 'bg-[var(--pg-active-row)] text-[var(--pg-text-primary)]'
              : 'text-[var(--pg-text-muted)] hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]'
          }`}
        >
          <Scan className="h-4 w-4" strokeWidth={1.5} />
        </button>

        <div className="mx-1 h-4 w-px bg-[var(--pg-border)]" />

        <div className="flex items-center rounded-lg border border-[var(--pg-border)] bg-[var(--pg-raised)] px-0.5">
          <button
            type="button"
            onClick={onZoomOut}
            title={t('toolbar.zoomOut')}
            aria-label={t('toolbar.zoomOut')}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[color] duration-150 hover:text-[var(--pg-text-primary)]"
          >
            <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={onResetZoom}
            title={t('toolbar.resetZoom')}
            className="w-12 text-center text-[12px] text-[var(--pg-text-primary)] tabular-nums transition-[color] duration-150 hover:text-[var(--pg-accent-text)]"
            style={{ fontFamily: 'var(--pg-font-mono)' }}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            title={t('toolbar.zoomIn')}
            aria-label={t('toolbar.zoomIn')}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--pg-text-muted)] transition-[color] duration-150 hover:text-[var(--pg-text-primary)]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </footer>
  );
};
