import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Eraser,
  Highlighter,
  Minus,
  MousePointer2,
  PenLine,
  PenTool,
  Square,
  TextCursorInput,
  Type,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { ShapeVariant, ToolType } from '../types/pdf';

interface ToolRailProps {
  activeTool: ToolType;
  shapeVariant: ShapeVariant;
  onSelectTool: (tool: ToolType) => void;
  onSelectShapeVariant: (variant: ShapeVariant) => void;
}

const SHAPE_VARIANTS: Array<{ id: ShapeVariant; icon: React.ReactNode }> = [
  { id: 'rect', icon: <Square className="h-4 w-4" strokeWidth={1.5} /> },
  { id: 'line', icon: <Minus className="h-4 w-4" strokeWidth={1.5} /> },
  { id: 'arrow', icon: <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} /> },
  { id: 'whiteout', icon: <Eraser className="h-4 w-4" strokeWidth={1.5} /> },
];

export const ToolRail: React.FC<ToolRailProps> = ({
  activeTool,
  shapeVariant,
  onSelectTool,
  onSelectShapeVariant,
}) => {
  const { t } = useI18n();
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const shapeWrapRef = useRef<HTMLDivElement | null>(null);

  const isShapeActive =
    activeTool === 'rect' ||
    activeTool === 'line' ||
    activeTool === 'arrow' ||
    activeTool === 'whiteout';

  useEffect(() => {
    if (!shapeMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (shapeWrapRef.current && !shapeWrapRef.current.contains(e.target as Node)) {
        setShapeMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShapeMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shapeMenuOpen]);

  const renderToolButton = (
    active: boolean,
    label: string,
    shortcut: string,
    icon: React.ReactNode,
    onClick: () => void,
    extraIndicator?: React.ReactNode,
  ) => (
    <div className="group relative flex items-center justify-center">
      {active && (
        <span
          aria-hidden="true"
          className="absolute -left-2 h-[18px] w-[3px] rounded-full bg-[var(--pg-accent)]"
        />
      )}
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label} (${shortcut})`}
        aria-pressed={active}
        title={`${label} (${shortcut})`}
        style={active ? { boxShadow: 'var(--pg-highlight-top)' } : undefined}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-[10px] border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${
          active
            ? 'border-[var(--pg-border-strong)] bg-[var(--pg-active-row)] text-[var(--pg-text-primary)]'
            : 'border-transparent text-[var(--pg-text-muted)] hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]'
        }`}
      >
        {icon}
        {extraIndicator}
      </button>
      <div
        role="tooltip"
        className="pointer-events-none absolute left-12 z-40 hidden items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--pg-text-primary)] shadow-[var(--pg-shadow-float)] group-hover:flex"
      >
        <span>{label}</span>
        <kbd className="pg-kbd">{shortcut}</kbd>
      </div>
    </div>
  );

  const activeShapeIcon =
    SHAPE_VARIANTS.find((v) => v.id === shapeVariant)?.icon ?? (
      <Square className="h-[18px] w-[18px]" strokeWidth={1.5} />
    );

  return (
    <nav
      aria-label={t('tools.shapes')}
      className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-[var(--pg-border)] bg-[var(--pg-shell)] py-3 select-none"
    >
      {renderToolButton(
        activeTool === 'select',
        t('tools.select'),
        'V',
        <MousePointer2 className="h-[18px] w-[18px]" strokeWidth={1.5} />,
        () => {
          setShapeMenuOpen(false);
          onSelectTool('select');
        },
      )}
      {renderToolButton(
        activeTool === 'smartText',
        t('tools.smartText'),
        'E',
        <TextCursorInput className="h-[18px] w-[18px]" strokeWidth={1.5} />,
        () => {
          setShapeMenuOpen(false);
          onSelectTool('smartText');
        },
      )}
      {renderToolButton(
        activeTool === 'text',
        t('tools.text'),
        'T',
        <Type className="h-[18px] w-[18px]" strokeWidth={1.5} />,
        () => {
          setShapeMenuOpen(false);
          onSelectTool('text');
        },
      )}

      <div className="my-1.5 h-px w-7 bg-[var(--pg-border)]" />

      {renderToolButton(
        activeTool === 'highlight',
        t('tools.highlight'),
        'H',
        <Highlighter className="h-[18px] w-[18px]" strokeWidth={1.5} />,
        () => {
          setShapeMenuOpen(false);
          onSelectTool('highlight');
        },
      )}

      {/* Shapes tool with flyout */}
      <div ref={shapeWrapRef} className="relative flex items-center justify-center">
        {renderToolButton(
          isShapeActive,
          t(`tools.${shapeVariant}`),
          'R',
          activeShapeIcon,
          () => {
            if (isShapeActive) {
              setShapeMenuOpen((v) => !v);
            } else {
              onSelectTool(shapeVariant);
              setShapeMenuOpen(true);
            }
          },
          <span
            aria-hidden="true"
            className="absolute right-1 bottom-1 h-1.5 w-1.5 rounded-br-[2px] border-r border-b border-current opacity-60"
          />,
        )}

        {shapeMenuOpen && (
          <div
            role="menu"
            className="absolute top-0 left-12 z-50 w-44 rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] p-1.5 shadow-[var(--pg-shadow-float)]"
          >
            {SHAPE_VARIANTS.map(({ id, icon }) => {
              const selected = shapeVariant === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    onSelectShapeVariant(id);
                    onSelectTool(id);
                    setShapeMenuOpen(false);
                  }}
                  className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-[background-color,color] duration-150 ${
                    selected
                      ? 'bg-[var(--pg-accent-soft)] font-medium text-[var(--pg-accent-text)]'
                      : 'text-[var(--pg-text-secondary)] hover:bg-[var(--pg-raised)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                    {icon}
                  </span>
                  <span>{t(`tools.${id}`)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {renderToolButton(
        activeTool === 'draw',
        t('tools.draw'),
        'P',
        <PenTool className="h-[18px] w-[18px]" strokeWidth={1.5} />,
        () => {
          setShapeMenuOpen(false);
          onSelectTool('draw');
        },
      )}
      {renderToolButton(
        activeTool === 'signature',
        t('tools.signature'),
        'S',
        <PenLine className="h-[18px] w-[18px]" strokeWidth={1.5} />,
        () => {
          setShapeMenuOpen(false);
          onSelectTool('signature');
        },
      )}
    </nav>
  );
};
