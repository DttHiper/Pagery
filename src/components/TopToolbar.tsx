import React from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  Download,
  Eraser,
  FilePlus2,
  FolderOpen,
  Highlighter,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  MousePointer2,
  PanelLeft,
  PenLine,
  PenTool,
  Plus,
  Redo2,
  Save,
  SaveAll,
  Square,
  Sun,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { ShapeVariant, ThemeMode, ToolType } from '../types/pdf';

interface TopToolbarProps {
  hasDocument: boolean;
  fileName: string | null;
  isDirty: boolean;
  activeTool: ToolType;
  shapeVariant: ShapeVariant;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  currentPage: number;
  totalPages: number;
  sidebarOpen: boolean;
  theme: ThemeMode;
  onSelectTool: (tool: ToolType) => void;
  onSelectShapeVariant: (variant: ShapeVariant) => void;
  onOpen: () => void;
  onMerge: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onOpenCompress: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  hasDocument,
  fileName,
  isDirty,
  activeTool,
  shapeVariant,
  canUndo,
  canRedo,
  zoom,
  currentPage,
  totalPages,
  sidebarOpen,
  theme,
  onSelectTool,
  onSelectShapeVariant,
  onOpen,
  onMerge,
  onSave,
  onSaveAs,
  onOpenCompress,
  onUndo,
  onRedo,
  onZoomIn,
  onZoomOut,
  onFitWidth,
  onFitPage,
  onToggleSidebar,
  onToggleTheme,
}) => {
  const { locale, setLocale, t } = useI18n();
  const [shapeMenuOpen, setShapeMenuOpen] = React.useState(false);

  const isShapeActive =
    activeTool === 'rect' ||
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    activeTool === 'whiteout';

  const toolBtn = (
    active: boolean,
    onClick: () => void,
    title: string,
    icon: React.ReactNode,
    shortcut?: string,
  ) => (
    <button
      type="button"
      disabled={!hasDocument}
      onClick={onClick}
      title={shortcut ? `${title} (${shortcut})` : title}
      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? 'bg-indigo-600 text-white shadow-sm'
          : 'text-zinc-700 hover:bg-zinc-200/80 dark:text-zinc-200 dark:hover:bg-zinc-800'
      }`}
    >
      {icon}
    </button>
  );

  const iconBtn = (
    disabled: boolean,
    onClick: () => void,
    title: string,
    icon: React.ReactNode,
    label?: string,
  ) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-200/80 disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-zinc-800"
    >
      {icon}
      {label && <span className="hidden xl:inline">{label}</span>}
    </button>
  );

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-3 dark:border-zinc-800 dark:bg-zinc-900">
      {/* Left: Brand & File Actions */}
      <div className="flex items-center gap-1.5">
        <div className="mr-1 flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-xs font-bold text-white shadow-sm">
            P
          </div>
          <span className="hidden text-sm font-semibold tracking-tight text-zinc-900 sm:inline dark:text-zinc-100">
            {t('app.name')}
          </span>
        </div>

        {hasDocument && (
          <button
            type="button"
            onClick={onToggleSidebar}
            title={t('toolbar.toggleSidebar')}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition ${
              sidebarOpen
                ? 'bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                : 'text-zinc-600 hover:bg-zinc-200/80 dark:text-zinc-400 dark:hover:bg-zinc-800'
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
        )}

        <div className="mx-1 h-5 w-px bg-zinc-200 dark:bg-zinc-800" />

        {iconBtn(false, onOpen, `${t('toolbar.open')} (Ctrl/Cmd+O)`, <FolderOpen className="h-4 w-4" />, t('toolbar.open'))}
        {iconBtn(!hasDocument, onMerge, t('toolbar.merge'), <FilePlus2 className="h-4 w-4" />)}
        {iconBtn(!hasDocument, onSave, `${t('toolbar.save')} (Ctrl/Cmd+S)`, <Save className="h-4 w-4" />, t('toolbar.save'))}
        {iconBtn(!hasDocument, onSaveAs, t('toolbar.saveAs'), <SaveAll className="h-4 w-4" />)}
        {iconBtn(!hasDocument, onOpenCompress, t('toolbar.compress'), <Download className="h-4 w-4" />)}
      </div>

      {/* Center: Editing Tools & History */}
      <div className="flex items-center gap-1">
        {toolBtn(activeTool === 'select', () => onSelectTool('select'), t('tools.select'), <MousePointer2 className="h-4 w-4" />, 'V')}
        {toolBtn(activeTool === 'text', () => onSelectTool('text'), t('tools.text'), <Type className="h-4 w-4" />, 'T')}
        {toolBtn(activeTool === 'smartText', () => onSelectTool('smartText'), t('tools.smartText'), <Wand2 className="h-4 w-4" />, 'E')}
        {toolBtn(activeTool === 'highlight', () => onSelectTool('highlight'), t('tools.highlight'), <Highlighter className="h-4 w-4" />, 'H')}

        {/* Shapes Dropdown */}
        <div className="relative flex items-center">
          <button
            type="button"
            disabled={!hasDocument}
            onClick={() => onSelectTool(shapeVariant)}
            title={`${t(`tools.${shapeVariant}`)} (R)`}
            className={`inline-flex h-8 items-center gap-1 rounded-l-md px-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
              isShapeActive
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-700 hover:bg-zinc-200/80 dark:text-zinc-200 dark:hover:bg-zinc-800'
            }`}
          >
            {shapeVariant === 'rect' && <Square className="h-4 w-4" />}
            {shapeVariant === 'line' && <Minus className="h-4 w-4" />}
            {shapeVariant === 'arrow' && <ArrowUpRight className="h-4 w-4" />}
            {shapeVariant === 'whiteout' && <Eraser className="h-4 w-4" />}
          </button>
          <button
            type="button"
            disabled={!hasDocument}
            onClick={() => setShapeMenuOpen((v) => !v)}
            title={t('tools.shapes')}
            className={`inline-flex h-8 items-center rounded-r-md px-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 ${
              isShapeActive
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'text-zinc-600 hover:bg-zinc-200/80 dark:text-zinc-300 dark:hover:bg-zinc-800'
            }`}
          >
            <ChevronDown className="h-3 w-3" />
          </button>
          {shapeMenuOpen && hasDocument && (
            <div
              onMouseLeave={() => setShapeMenuOpen(false)}
              className="absolute top-9 left-0 z-40 w-40 rounded-lg border border-zinc-200 bg-white p-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            >
              {(
                [
                  ['rect', <Square key="r" className="h-3.5 w-3.5" />],
                  ['line', <Minus key="l" className="h-3.5 w-3.5" />],
                  ['arrow', <ArrowUpRight key="a" className="h-3.5 w-3.5" />],
                  ['whiteout', <Eraser key="w" className="h-3.5 w-3.5" />],
                ] as Array<[ShapeVariant, React.ReactNode]>
              ).map(([variant, icon]) => (
                <button
                  key={variant}
                  type="button"
                  onClick={() => {
                    onSelectShapeVariant(variant);
                    onSelectTool(variant);
                    setShapeMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                    shapeVariant === variant
                      ? 'bg-indigo-600/15 text-indigo-600 dark:text-indigo-300'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800'
                  }`}
                >
                  {icon}
                  <span>{t(`tools.${variant}`)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {toolBtn(activeTool === 'draw', () => onSelectTool('draw'), t('tools.draw'), <PenTool className="h-4 w-4" />, 'P')}
        {toolBtn(activeTool === 'signature', () => onSelectTool('signature'), t('tools.signature'), <PenLine className="h-4 w-4" />, 'S')}

        <div className="mx-1 h-5 w-px bg-zinc-200 dark:bg-zinc-800" />

        {iconBtn(!canUndo, onUndo, `${t('toolbar.undo')} (Ctrl/Cmd+Z)`, <Undo2 className="h-4 w-4" />)}
        {iconBtn(!canRedo, onRedo, `${t('toolbar.redo')} (Ctrl/Cmd+Shift+Z)`, <Redo2 className="h-4 w-4" />)}
      </div>

      {/* Right: Zoom, Page Info, Language, Theme */}
      <div className="flex items-center gap-1.5">
        {hasDocument && (
          <>
            <div className="hidden items-center gap-1 text-xs text-zinc-500 lg:flex dark:text-zinc-400">
              <span className="max-w-32 truncate font-medium text-zinc-700 dark:text-zinc-200">
                {fileName}
              </span>
              {isDirty && (
                <span
                  title={t('common.unsaved')}
                  className="h-2 w-2 rounded-full bg-amber-500"
                />
              )}
              <span className="mx-1 text-zinc-300 dark:text-zinc-700">|</span>
              <span>{t('toolbar.pageOf', { current: currentPage, total: totalPages })}</span>
            </div>

            <div className="flex items-center rounded-md border border-zinc-200 bg-white px-1 dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                onClick={onZoomOut}
                title={t('toolbar.zoomOut')}
                className="p-1 text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-11 text-center text-xs font-medium tabular-nums text-zinc-700 dark:text-zinc-200">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={onZoomIn}
                title={t('toolbar.zoomIn')}
                className="p-1 text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {iconBtn(false, onFitWidth, t('toolbar.fitWidth'), <Maximize2 className="h-3.5 w-3.5" />)}
            {iconBtn(false, onFitPage, t('toolbar.fitPage'), <Minimize2 className="h-3.5 w-3.5" />)}
          </>
        )}

        <div className="mx-1 h-5 w-px bg-zinc-200 dark:bg-zinc-800" />

        <button
          type="button"
          onClick={() => setLocale(locale === 'en' ? 'tr' : 'en')}
          title={t('toolbar.language')}
          className="inline-flex h-8 items-center rounded-md border border-zinc-200 px-2 text-xs font-semibold uppercase text-zinc-700 transition hover:bg-zinc-200/70 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {locale.toUpperCase()}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? t('toolbar.themeDark') : t('toolbar.themeLight')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-600 transition hover:bg-zinc-200/80 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
};
