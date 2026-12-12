import React from 'react';
import {
  FileDown,
  FilePlus2,
  FolderOpen,
  Moon,
  PanelLeft,
  Redo2,
  Save,
  SaveAll,
  Sun,
  Undo2,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { ThemeMode } from '../types/pdf';
import { PageryMark } from './PageryMark';

interface TopToolbarProps {
  hasDocument: boolean;
  fileName: string | null;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  sidebarOpen: boolean;
  theme: ThemeMode;
  onOpen: () => void;
  onMerge: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onOpenCompress: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  hasDocument,
  fileName,
  isDirty,
  canUndo,
  canRedo,
  sidebarOpen,
  theme,
  onOpen,
  onMerge,
  onSave,
  onSaveAs,
  onOpenCompress,
  onUndo,
  onRedo,
  onToggleSidebar,
  onToggleTheme,
}) => {
  const { locale, setLocale, t } = useI18n();

  const ghostBtn = (
    disabled: boolean,
    onClick: () => void,
    title: string,
    icon: React.ReactNode,
    label?: string,
    active?: boolean,
  ) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`inline-flex h-8 items-center justify-center gap-2 rounded-lg text-[13px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 ${
        label ? 'px-2.5' : 'w-8'
      } ${
        active
          ? 'bg-[var(--pg-active-row)] text-[var(--pg-text-primary)]'
          : 'text-[var(--pg-text-secondary)] hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]'
      }`}
    >
      {icon}
      {label && <span className="hidden lg:inline">{label}</span>}
    </button>
  );

  return (
    <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-[var(--pg-border)] bg-[var(--pg-header)] px-4 select-none">
      {/* Left: Brand & File actions */}
      <div className="flex min-w-0 items-center gap-1.5">
        <div className="mr-1 flex shrink-0 items-center gap-2 text-[var(--pg-text-primary)]">
          <PageryMark className="h-5 w-5" />
          <span className="text-[15px] font-medium leading-none">
            {t('app.name')}
          </span>
        </div>

        {hasDocument && (
          <>
            <div className="mx-1 h-4 w-px shrink-0 bg-[var(--pg-border)]" />
            {ghostBtn(
              false,
              onToggleSidebar,
              t('toolbar.toggleSidebar'),
              <PanelLeft className="h-4 w-4" strokeWidth={1.5} />,
              undefined,
              sidebarOpen,
            )}
            <div className="mx-0.5 h-4 w-px shrink-0 bg-[var(--pg-border)]" />
            {ghostBtn(
              false,
              onOpen,
              `${t('toolbar.open')} (Ctrl/Cmd+O)`,
              <FolderOpen className="h-4 w-4" strokeWidth={1.5} />,
              t('toolbar.open'),
            )}
            {ghostBtn(
              false,
              onMerge,
              t('toolbar.merge'),
              <FilePlus2 className="h-4 w-4" strokeWidth={1.5} />,
            )}
            <button
              type="button"
              onClick={onSave}
              title={`${t('toolbar.save')} (Ctrl/Cmd+S)`}
              aria-label={t('toolbar.save')}
              className={`inline-flex h-8 items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98] ${
                isDirty
                  ? 'bg-[var(--pg-btn-primary-bg)] text-[var(--pg-btn-primary-fg)] hover:bg-[var(--pg-btn-primary-hover)]'
                  : 'text-[var(--pg-text-secondary)] hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              <Save className="h-4 w-4" strokeWidth={1.5} />
              <span className="hidden lg:inline">{t('toolbar.save')}</span>
            </button>
            {ghostBtn(
              false,
              onSaveAs,
              t('toolbar.saveAs'),
              <SaveAll className="h-4 w-4" strokeWidth={1.5} />,
            )}
            {ghostBtn(
              false,
              onOpenCompress,
              t('toolbar.compress'),
              <FileDown className="h-4 w-4" strokeWidth={1.5} />,
            )}
          </>
        )}
      </div>

      {/* Center: Active document title */}
      <div className="flex min-w-0 items-center justify-center">
        {hasDocument && fileName && (
          <div className="flex max-w-[260px] items-center gap-2 rounded-lg px-2.5 py-1">
            <span className="truncate text-[13px] font-medium text-[var(--pg-text-primary)]">
              {fileName}
            </span>
            {isDirty && (
              <span
                title={t('common.unsaved')}
                aria-label={t('common.unsaved')}
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pg-warning)]"
              />
            )}
          </div>
        )}
      </div>

      {/* Right: History, Language, Theme */}
      <div className="flex items-center justify-end gap-1.5">
        {hasDocument && (
          <>
            {ghostBtn(
              !canUndo,
              onUndo,
              `${t('toolbar.undo')} (Ctrl/Cmd+Z)`,
              <Undo2 className="h-4 w-4" strokeWidth={1.5} />,
            )}
            {ghostBtn(
              !canRedo,
              onRedo,
              `${t('toolbar.redo')} (Ctrl/Cmd+Shift+Z)`,
              <Redo2 className="h-4 w-4" strokeWidth={1.5} />,
            )}
            <div className="mx-1 h-4 w-px bg-[var(--pg-border)]" />
          </>
        )}

        <div
          role="group"
          aria-label={t('toolbar.language')}
          className="inline-flex h-8 items-center rounded-lg border border-[var(--pg-border)] bg-[var(--pg-raised)] p-0.5"
        >
          {(['en', 'tr'] as const).map((code) => {
            const active = locale === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setLocale(code)}
                aria-pressed={active}
                className={`inline-flex h-full items-center rounded-md px-2 text-[12px] font-medium transition-[background-color,color] duration-150 ${
                  active
                    ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                    : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
                }`}
                style={{ fontFamily: 'var(--pg-font-mono)' }}
              >
                {code === 'en' ? 'EN' : 'TR'}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? t('toolbar.themeDark') : t('toolbar.themeLight')}
          aria-label={theme === 'dark' ? t('toolbar.themeDark') : t('toolbar.themeLight')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--pg-text-secondary)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)] active:scale-[0.98]"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" strokeWidth={1.5} />
          ) : (
            <Moon className="h-4 w-4" strokeWidth={1.5} />
          )}
        </button>
      </div>
    </header>
  );
};
