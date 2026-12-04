import React from 'react';
import {
  ArrowDownToLine,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { UpdateInfo, UpdateInstallStage, UpdateProgress } from '../lib/platform';

export type { UpdateInstallStage, UpdateProgress };

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

interface UpdateModalProps {
  updateInfo: UpdateInfo | null;
  installProgress: UpdateProgress | null;
  installError: string | null;
  onUpdateNow: () => void;
  onOpenReleasePage: () => void;
  onRemindLater: () => void;
  onSkipVersion: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  updateInfo,
  installProgress,
  installError,
  onUpdateNow,
  onOpenReleasePage,
  onRemindLater,
  onSkipVersion,
}) => {
  const { t } = useI18n();

  if (!updateInfo) return null;

  if (!updateInfo.hasUpdate) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
        <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t('updateModal.upToDateTitle')}
              </h2>
            </div>
            <button
              type="button"
              onClick={onRemindLater}
              className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 p-5 text-center">
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t('updateModal.upToDateSubtitle', {
                version: updateInfo.currentVersion,
              })}
            </p>
            <button
              type="button"
              onClick={onRemindLater}
              className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              {t('updateModal.ok')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isBusy = installProgress !== null;
  const stage = installProgress?.stage ?? null;
  const overallPercent = Math.max(0, Math.min(100, installProgress?.percent ?? 0));
  const downloadDone = stage === 'installing' || stage === 'restarting';
  const installDone = stage === 'restarting';
  const downloadPct = downloadDone
    ? 100
    : stage === 'downloading'
      ? Math.max(0, Math.min(100, installProgress?.stagePercent ?? 0))
      : 0;
  const installPct = installDone
    ? 100
    : stage === 'installing'
      ? Math.max(0, Math.min(100, installProgress?.stagePercent ?? 0))
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('updateModal.title')}
            </h2>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRemindLater}
            className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 disabled:opacity-40 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            {t('updateModal.subtitle')}
          </p>

          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('updateModal.currentVersion')}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                v{updateInfo.currentVersion}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('updateModal.latestVersion')}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                v{updateInfo.latestVersion}
              </div>
            </div>
          </div>

          {updateInfo.releaseNotes.trim() && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                {t('updateModal.notesTitle')}
              </div>
              <div className="max-h-36 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs whitespace-pre-wrap leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                {updateInfo.releaseNotes}
              </div>
            </div>
          )}

          {installProgress && (
            <div className="space-y-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3.5 dark:border-indigo-400/20 dark:bg-indigo-500/10">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-100">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                  <span>{t(`updateModal.${installProgress.stage}`)}</span>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                  {overallPercent}%
                </span>
              </div>

              <div
                className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
                role="progressbar"
                aria-valuenow={overallPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-200 ease-out dark:bg-indigo-500"
                  style={{ width: `${overallPercent}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      stage === 'downloading'
                        ? 'font-semibold text-indigo-600 dark:text-indigo-400'
                        : downloadDone
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ''
                    }`}
                  >
                    {downloadDone && <Check className="h-3 w-3" />}
                    <span>
                      {t('updateModal.stepDownload')} ({downloadPct}%)
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      stage === 'installing'
                        ? 'font-semibold text-indigo-600 dark:text-indigo-400'
                        : installDone
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ''
                    }`}
                  >
                    {installDone && <Check className="h-3 w-3" />}
                    <span>
                      {t('updateModal.stepInstall')} ({installPct}%)
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      stage === 'restarting'
                        ? 'font-semibold text-indigo-600 dark:text-indigo-400'
                        : ''
                    }`}
                  >
                    <span>{t('updateModal.stepRestart')}</span>
                  </span>
                </div>

                {installProgress.downloadedBytes > 0 && (
                  <span className="font-mono tabular-nums text-[10px] text-zinc-500 dark:text-zinc-400">
                    {installProgress.totalBytes && installProgress.totalBytes > 0
                      ? `${formatBytes(installProgress.downloadedBytes)} / ${formatBytes(installProgress.totalBytes)}`
                      : formatBytes(installProgress.downloadedBytes)}
                  </span>
                )}
              </div>
            </div>
          )}

          {installError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
              <p>{installError}</p>
              <button
                type="button"
                onClick={onOpenReleasePage}
                className="mt-2 inline-flex items-center gap-1 font-semibold underline hover:opacity-80"
              >
                <ExternalLink className="h-3 w-3" />
                <span>{t('updateModal.openReleasePage')}</span>
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-zinc-200 pt-3.5 dark:border-zinc-800">
            <button
              type="button"
              disabled={isBusy}
              onClick={onUpdateNow}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-70"
            >
              {isBusy && stage ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>
                    {t(`updateModal.${stage}`)} ({overallPercent}%)
                  </span>
                </>
              ) : (
                <>
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  <span>{t('updateModal.updateNow')}</span>
                </>
              )}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onRemindLater}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>{t('updateModal.remindLater')}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onSkipVersion}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>{t('updateModal.skipVersion')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
