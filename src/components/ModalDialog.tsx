import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../i18n';

interface ModalDialogProps {
  isOpen: boolean;
  title: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  dismissible?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export const ModalDialog: React.FC<ModalDialogProps> = ({
  isOpen,
  title,
  icon,
  maxWidthClass = 'max-w-md',
  dismissible = true,
  onClose,
  children,
}) => {
  const { t } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback light-dismiss for engines without native HTMLDialogElement closedBy (e.g. WKWebView/Safari)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen || !dismissible) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutsideRef.current = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutsideRef.current && isOutside(e)) {
        onClose();
      }
      pressedOutsideRef.current = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [isOpen, dismissible, onClose]);

  const closedByProps = {
    closedby: dismissible ? 'any' : 'none',
  } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...closedByProps}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissible) onClose();
      }}
      onClose={() => {
        if (isOpen && dismissible) onClose();
      }}
      className={`pg-dialog w-full ${maxWidthClass}`}
    >
      {isOpen && (
        <div className="overflow-hidden rounded-2xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] text-[var(--pg-text-primary)] shadow-[var(--pg-shadow-float)]">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--pg-border)] px-6 py-4">
            <div className="flex min-w-0 items-center gap-2.5">
              {icon && (
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--pg-raised)] text-[var(--pg-text-secondary)]">
                  {icon}
                </span>
              )}
              <h1
                id={titleId}
                className="truncate text-[15px] font-medium text-[var(--pg-text-primary)]"
              >
                {title}
              </h1>
            </div>
            <button
              type="button"
              disabled={!dismissible}
              onClick={onClose}
              aria-label={t('common.close')}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
};
