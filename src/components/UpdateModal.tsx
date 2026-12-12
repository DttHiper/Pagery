import React from 'react';
import {
  ArrowDownToLine,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  SkipForward,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { UpdateInfo, UpdateInstallStage, UpdateProgress } from '../lib/platform';
import { ModalDialog } from './ModalDialog';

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

  const changes = updateInfo?.releaseNotes
    .split(/^#{1,6}\s+(?:Downloads|İndirmeler)\s*$/im, 1)[0]
    .replace(/^#{1,6}\s+Pagery v?[\d.]+\s*$/im, '')
    .replace(/^#{1,6}\s+New Features\s*$/im, t('updateModal.features'))
    .replace(/^#{1,6}\s+Fixes\s*$/im, t('updateModal.fixes'))
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*+] +/gm, '• ')
    .replace(/\*\*|`/g, '')
    .replace(/\n\s*\n/g, '\n')
    .trim();

  const isOpen = updateInfo !== null;
  const isUpToDate = updateInfo !== null && !updateInfo.hasUpdate;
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
    <ModalDialog
      isOpen={isOpen}
      title={isUpToDate ? t('updateModal.upToDateTitle') : t('updateModal.title')}
      icon={
        isUpToDate ? (
          <CheckCircle2
            className="h-4 w-4 text-[var(--pg-success)]"
            strokeWidth={1.5}
          />
        ) : (
          <ArrowDownToLine className="h-4 w-4" strokeWidth={1.5} />
        )
      }
      maxWidthClass={isUpToDate ? 'max-w-sm' : 'max-w-md'}
      dismissible={!isBusy}
      onClose={onRemindLater}
    >
      {updateInfo && isUpToDate && (
        <div className="space-y-5 p-6">
          <p className="text-[13px] leading-[1.6] text-[var(--pg-text-secondary)]">
            {t('updateModal.upToDateSubtitle', {
              version: updateInfo.currentVersion,
            })}
          </p>
          <button
            type="button"
            onClick={onRemindLater}
            className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-[var(--pg-btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--pg-btn-primary-fg)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-btn-primary-hover)] active:scale-[0.98]"
          >
            {t('updateModal.ok')}
          </button>
        </div>
      )}

      {updateInfo && !isUpToDate && (
        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--pg-text-secondary)]">
            <span>{t('updateModal.currentVersion')} <span className="tabular-nums">v{updateInfo.currentVersion}</span></span>
            <span className="font-medium text-[var(--pg-accent-text)]">
              {t('updateModal.latestVersion')} <span className="tabular-nums">v{updateInfo.latestVersion}</span>
            </span>
          </div>

          {!isBusy && (
            <section>
              <h2 className="mb-2 text-[14px] font-medium">{t('updateModal.notesTitle')}</h2>
              {changes ? (
                <div
                  tabIndex={0}
                  className="max-h-[min(13rem,32dvh)] space-y-2 overflow-y-auto rounded-xl border border-[var(--pg-border)] bg-[var(--pg-raised)] p-3.5 text-[13px] leading-[1.5] text-[var(--pg-text-secondary)] [overflow-wrap:anywhere]"
                >
                  {changes.split('\n').map((line, index) => (
                    <p key={index} className={line.startsWith('• ') ? 'pl-3 -indent-3' : 'font-medium text-[var(--pg-text-primary)]'}>
                      {line}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-[13px] text-[var(--pg-text-secondary)]">
                  {t('updateModal.noNotes')}{' '}
                  {!installError && (
                    <button type="button" onClick={onOpenReleasePage} className="underline">
                      {t('updateModal.openReleasePage')}
                    </button>
                  )}
                </p>
              )}
            </section>
          )}

          {installProgress && (
            <div className="space-y-3 rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] p-4">
              <div className="flex items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center gap-2 font-medium text-[var(--pg-text-primary)]">
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin text-[var(--pg-accent)]"
                    strokeWidth={1.75}
                  />
                  <span>{t(`updateModal.${installProgress.stage}`)}</span>
                </div>
                <span
                  className="text-[12px] font-medium text-[var(--pg-accent-text)] tabular-nums"
                  style={{ fontFamily: 'var(--pg-font-mono)' }}
                >
                  {overallPercent}%
                </span>
              </div>

              <div
                className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--pg-border-strong)]"
                role="progressbar"
                aria-valuenow={overallPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-[var(--pg-accent)] transition-[width] duration-200 ease-out"
                  style={{ width: `${overallPercent}%` }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--pg-text-muted)]">
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      stage === 'downloading'
                        ? 'font-medium text-[var(--pg-text-primary)]'
                        : downloadDone
                          ? 'text-[var(--pg-success)]'
                          : ''
                    }`}
                  >
                    {downloadDone && <Check className="h-3 w-3" strokeWidth={1.75} />}
                    <span>
                      {t('updateModal.stepDownload')} ({downloadPct}%)
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      stage === 'installing'
                        ? 'font-medium text-[var(--pg-text-primary)]'
                        : installDone
                          ? 'text-[var(--pg-success)]'
                          : ''
                    }`}
                  >
                    {installDone && <Check className="h-3 w-3" strokeWidth={1.75} />}
                    <span>
                      {t('updateModal.stepInstall')} ({installPct}%)
                    </span>
                  </span>
                  <span
                    className={
                      stage === 'restarting'
                        ? 'font-medium text-[var(--pg-text-primary)]'
                        : ''
                    }
                  >
                    {t('updateModal.stepRestart')}
                  </span>
                </div>

                {installProgress.downloadedBytes > 0 && (
                  <span
                    className="tabular-nums text-[11px]"
                    style={{ fontFamily: 'var(--pg-font-mono)' }}
                  >
                    {installProgress.totalBytes && installProgress.totalBytes > 0
                      ? `${formatBytes(installProgress.downloadedBytes)} / ${formatBytes(installProgress.totalBytes)}`
                      : formatBytes(installProgress.downloadedBytes)}
                  </span>
                )}
              </div>
            </div>
          )}

          {installError && (
            <div className="rounded-xl border border-[var(--pg-danger)]/30 bg-[var(--pg-danger-soft)] p-3.5 text-[12px] text-[var(--pg-danger)]">
              <p>{installError}</p>
              <button
                type="button"
                onClick={onOpenReleasePage}
                className="mt-2 inline-flex items-center gap-1.5 font-medium underline hover:opacity-80"
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{t('updateModal.openReleasePage')}</span>
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 border-t border-[var(--pg-border)] pt-4">
            <button
              type="button"
              disabled={isBusy}
              onClick={onUpdateNow}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--pg-btn-primary-bg)] px-4 text-[13px] font-medium text-[var(--pg-btn-primary-fg)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-btn-primary-hover)] active:scale-[0.98] disabled:opacity-60"
            >
              {isBusy && stage ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  <span>
                    {t(`updateModal.${stage}`)} ({overallPercent}%)
                  </span>
                </>
              ) : (
                <>
                  <ArrowDownToLine className="h-4 w-4" strokeWidth={1.5} />
                  <span>{t('updateModal.updateNow')}</span>
                </>
              )}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={onRemindLater}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-3 text-[12px] font-medium text-[var(--pg-text-primary)] transition-[background-color] duration-150 hover:bg-[var(--pg-hover)] disabled:opacity-40"
              >
                <Clock className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{t('updateModal.remindLater')}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onSkipVersion}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-3 text-[12px] font-medium text-[var(--pg-text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-hover)] hover:text-[var(--pg-text-primary)] disabled:opacity-40"
              >
                <SkipForward className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{t('updateModal.skipVersion')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </ModalDialog>
  );
};
