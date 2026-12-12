import React from 'react';
import { FolderOpen } from 'lucide-react';
import { useI18n } from '../i18n';

interface WelcomeScreenProps {
  onOpenPdf: () => void;
  isDragOver?: boolean;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onOpenPdf,
  isDragOver = false,
}) => {
  const { t } = useI18n();

  const shortcuts: Array<[string, string[]]> = [
    [t('welcome.shortcutOpen'), ['⌘/Ctrl', 'O']],
    [t('welcome.shortcutSave'), ['⌘/Ctrl', 'S']],
    [t('welcome.shortcutUndo'), ['⌘/Ctrl', 'Z']],
    [t('welcome.shortcutTools'), ['V', 'E', 'T', 'H', 'R', 'P', 'S']],
    [t('welcome.shortcutDelete'), ['Del']],
  ];

  return (
    <main className="relative flex flex-1 items-center overflow-auto bg-[var(--pg-canvas)]">
      {isDragOver && (
        <div className="pointer-events-none fixed inset-4 z-40 flex items-center justify-center rounded-2xl border-2 border-dashed border-[var(--pg-accent)] bg-[var(--pg-canvas)]/90">
          <div className="rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] px-5 py-3 text-[14px] font-medium text-[var(--pg-text-primary)] shadow-[var(--pg-shadow-float)]">
            {t('welcome.dropActive')}
          </div>
        </div>
      )}

      <div className="pg-enter mx-auto grid w-full max-w-[1160px] grid-cols-1 items-center gap-12 px-8 py-12 lg:grid-cols-12">
        {/* Left: Calm editorial workspace welcome */}
        <div className="lg:col-span-6">
          <div className="inline-flex items-center gap-2 text-[12px] text-[var(--pg-text-muted)]">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[var(--pg-success)]"
            />
            <span style={{ fontFamily: 'var(--pg-font-mono)' }}>
              {t('welcome.offlineBadge')}
            </span>
          </div>

          <h1
            className="mt-4 text-[36px] font-normal leading-[1.12] tracking-[-0.02em] text-[var(--pg-text-primary)]"
            style={{ fontFamily: 'var(--pg-font-editorial)' }}
          >
            {t('welcome.title')}
          </h1>

          <p className="mt-4 max-w-[30rem] text-[15px] leading-[1.6] text-[var(--pg-text-secondary)]">
            {t('welcome.subtitle')}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onOpenPdf}
              className="inline-flex h-11 items-center gap-2.5 rounded-[10px] bg-[var(--pg-btn-primary-bg)] px-5 text-[14px] font-medium text-[var(--pg-btn-primary-fg)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-btn-primary-hover)] active:scale-[0.98]"
            >
              <FolderOpen className="h-4 w-4" strokeWidth={1.5} />
              <span>{t('welcome.openButton')}</span>
            </button>
            <span className="text-[13px] text-[var(--pg-text-muted)]">
              {t('welcome.dropHint')}
            </span>
          </div>

          {/* Signature keycap shortcut reference */}
          <div className="mt-12 border-t border-[var(--pg-border)] pt-6">
            <h2 className="mb-4 text-[13px] font-medium text-[var(--pg-text-secondary)]">
              {t('welcome.shortcutsTitle')}
            </h2>
            <div className="grid grid-cols-1 gap-x-8 gap-y-2.5 sm:grid-cols-2">
              {shortcuts.map(([desc, keys]) => (
                <div
                  key={desc}
                  className="flex items-center justify-between gap-3 text-[13px]"
                >
                  <span className="text-[var(--pg-text-secondary)]">{desc}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    {keys.map((k) => (
                      <kbd key={k} className="pg-kbd">
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Real-material Archival Paper & Proofing Sheet Specimen */}
        <div aria-hidden="true" className="lg:col-span-6">
          <div className="relative rounded-2xl border border-[var(--pg-border)] bg-[var(--pg-shell)] p-8">
            {/* Corner drafting crop ticks */}
            <span className="absolute top-3 left-3 h-2.5 w-2.5 border-t border-l border-[var(--pg-border-strong)]" />
            <span className="absolute top-3 right-3 h-2.5 w-2.5 border-t border-r border-[var(--pg-border-strong)]" />
            <span className="absolute bottom-3 left-3 h-2.5 w-2.5 border-b border-l border-[var(--pg-border-strong)]" />
            <span className="absolute right-3 bottom-3 h-2.5 w-2.5 border-r border-b border-[var(--pg-border-strong)]" />

            <div className="relative mx-auto max-w-[380px] py-2">
              {/* Back archival sheet */}
              <div
                className="absolute inset-0 translate-x-2 translate-y-2 -rotate-[2deg] rounded-[6px] border border-black/10 bg-[#f4f1ea]"
                style={{ boxShadow: '0 8px 20px rgba(0, 0, 0, 0.14)' }}
              />

              {/* Front archival PDF sheet */}
              <div
                className="relative rounded-[6px] border border-black/10 bg-[#fdfcfa] p-7 text-[#1c1b18]"
                style={{ boxShadow: 'var(--pg-shadow-sheet)' }}
              >
                {/* Folio header */}
                <div
                  className="flex items-center justify-between border-b border-[#e7e3da] pb-3 text-[10px] text-[#7a756b] tabular-nums"
                  style={{ fontFamily: 'var(--pg-font-mono)' }}
                >
                  <span>{t('welcome.specimenTag')}</span>
                  <span>01 / 04</span>
                </div>

                {/* Editorial specimen title */}
                <div
                  className="mt-5 text-[19px] font-normal leading-snug text-[#181817]"
                  style={{ fontFamily: 'var(--pg-font-editorial)' }}
                >
                  {t('welcome.specimenTitle')}
                </div>

                <p className="mt-3 text-[12px] leading-[1.65] text-[#4e4b45]">
                  {t('welcome.specimenLine1')}
                </p>

                {/* Proofing moment 1: Inline direct-edit selection frame with 4 corner handles */}
                <div className="relative mt-4 rounded-[2px] border-[1.5px] border-[#c24724] bg-[#c24724]/[0.04] px-2.5 py-1.5 text-[12px] font-medium text-[#181817]">
                  <span>{t('welcome.specimenEdited')}</span>
                  <span className="absolute -top-[4px] -left-[4px] h-[7px] w-[7px] rounded-[1px] border-[1.5px] border-[#c24724] bg-white" />
                  <span className="absolute -top-[4px] -right-[4px] h-[7px] w-[7px] rounded-[1px] border-[1.5px] border-[#c24724] bg-white" />
                  <span className="absolute -bottom-[4px] -left-[4px] h-[7px] w-[7px] rounded-[1px] border-[1.5px] border-[#c24724] bg-white" />
                  <span className="absolute -right-[4px] -bottom-[4px] h-[7px] w-[7px] rounded-[1px] border-[1.5px] border-[#c24724] bg-white" />
                </div>

                {/* Proofing moment 2: Warm highlighter pass */}
                <p className="mt-4 text-[12px] leading-[1.65] text-[#4e4b45]">
                  <span className="rounded-[2px] bg-[#f5c542]/40 px-1 py-0.5 text-[#181817]">
                    {t('welcome.specimenHighlight')}
                  </span>
                  {' — '}
                  {t('welcome.specimenLine2')}
                </p>

                {/* Proofing moment 3: Fountain-pen signature stroke */}
                <div className="mt-6 flex items-end justify-between border-t border-[#e7e3da] pt-4">
                  <span className="text-[11px] text-[#7a756b]">
                    {t('welcome.specimenSignedBy')}
                  </span>
                  <svg
                    viewBox="0 0 140 38"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-8 w-28 text-[#1e293b]"
                  >
                    <path
                      d="M8 28C15 14 23 6 26 9C29 12 20 27 25 28C30 29 38 16 44 17C48 18 44 26 49 26C55 26 62 14 68 15C73 16 70 25 76 25C83 25 91 18 98 20C106 22 117 22 132 19"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              </div>
            </div>

            <div
              className="mt-5 flex items-center justify-between text-[11px] text-[var(--pg-text-muted)] tabular-nums"
              style={{ fontFamily: 'var(--pg-font-mono)' }}
            >
              <span>A4 · 210 × 297 mm</span>
              <span>100%</span>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};
