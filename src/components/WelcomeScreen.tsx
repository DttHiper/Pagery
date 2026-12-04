import React from 'react';
import { FileUp, Keyboard, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n';

interface WelcomeScreenProps {
  onOpenPdf: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ onOpenPdf }) => {
  const { t } = useI18n();

  const shortcuts: Array<[string, string]> = [
    ['Ctrl/Cmd + O', t('welcome.shortcutOpen')],
    ['Ctrl/Cmd + S', t('welcome.shortcutSave')],
    ['Ctrl/Cmd + Z / Shift+Z', t('welcome.shortcutUndo')],
    ['V / T / E / H / R / P / S', t('welcome.shortcutTools')],
    ['Delete / Backspace', t('welcome.shortcutDelete')],
  ];

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-2xl border border-dashed border-zinc-300 bg-white/80 p-10 text-center shadow-sm dark:border-zinc-700 dark:bg-zinc-900/70">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
          <FileUp className="h-7 w-7" />
        </div>

        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          {t('welcome.title')}
        </h1>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-zinc-600 dark:text-zinc-400">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
          <span>{t('welcome.subtitle')}</span>
        </p>

        <div className="mt-6 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={onOpenPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
          >
            <FileUp className="h-4 w-4" />
            <span>{t('welcome.openButton')}</span>
          </button>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('welcome.dropHint')}
          </span>
        </div>

        <div className="mt-8 border-t border-zinc-200 pt-5 text-left dark:border-zinc-800">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            <Keyboard className="h-3.5 w-3.5" />
            <span>{t('welcome.shortcutsTitle')}</span>
          </div>
          <div className="space-y-2">
            {shortcuts.map(([keys, desc]) => (
              <div
                key={keys}
                className="flex items-center justify-between gap-4 text-xs"
              >
                <span className="text-zinc-600 dark:text-zinc-400">{desc}</span>
                <kbd className="shrink-0 rounded border border-zinc-300 bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
