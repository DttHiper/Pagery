import React, { useEffect, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  Loader2,
  Minus,
  PenLine,
  Plus,
  ScanText,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { resolveFontDefinition } from '../lib/fontCatalog';
import { hasMathSymbols } from '../lib/fontMatcher';
import { isTauriEnv } from '../lib/platform';
import { FontPicker } from './FontPicker';
import { MathSymbolBar } from './MathSymbolBar';
import type { PageTextStatus } from './PageCanvas';
import type {
  Annotation,
  FontFamily,
  Rotation,
  ShapeVariant,
  TextAlign,
  ToolDefaults,
  ToolType,
} from '../types/pdf';

interface PropertiesPanelProps {
  activeTool: ToolType;
  shapeVariant: ShapeVariant;
  selectedAnnotation: Annotation | null;
  defaults: ToolDefaults;
  activePageTextStatus?: PageTextStatus | null;
  onScanActivePageOcr?: () => void;
  onChangeDefaults: (patch: Partial<ToolDefaults>) => void;
  onUpdateSelected: (patch: Partial<Annotation>) => void;
  onInsertMathSymbol?: (symbol: string) => void;
  onDeleteSelected: () => void;
  onSelectShapeVariant: (variant: ShapeVariant) => void;
  onOpenSignatureModal: () => void;
}

const INK_SWATCHES = ['#111827', '#475569', '#c24724', '#2563eb', '#15803d'];
const HIGHLIGHT_SWATCHES = ['#fde047', '#fdba74', '#86efac', '#93c5fd', '#fda4af'];
const PATCH_SWATCHES = ['#ffffff', '#fdfcfa', '#f4f4f5', '#181817'];

interface SwatchPickerProps {
  label: string;
  value: string;
  swatches: string[];
  customLabel: string;
  onChange: (color: string) => void;
}

const SwatchPicker: React.FC<SwatchPickerProps> = ({
  label,
  value,
  swatches,
  customLabel,
  onChange,
}) => (
  <div>
    <div className="mb-2 flex items-center justify-between">
      <span className="text-[12px] text-[var(--pg-text-muted)]">{label}</span>
      <span
        className="text-[11px] uppercase text-[var(--pg-text-muted)] tabular-nums"
        style={{ fontFamily: 'var(--pg-font-mono)' }}
      >
        {value}
      </span>
    </div>
    <div className="flex items-center gap-2">
      {swatches.map((hex) => {
        const active = value.toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={hex}
            type="button"
            onClick={() => onChange(hex)}
            title={hex}
            aria-label={hex}
            aria-pressed={active}
            className={`h-6 w-6 rounded-full border transition-[transform,box-shadow] duration-150 active:scale-95 ${
              active
                ? 'border-[var(--pg-text-primary)] ring-2 ring-[var(--pg-accent)] ring-offset-2 ring-offset-[var(--pg-shell)]'
                : 'border-[var(--pg-border-strong)]'
            }`}
            style={{ backgroundColor: hex }}
          />
        );
      })}
      <label
        title={customLabel}
        className="relative ml-auto inline-flex h-6 w-7 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-[var(--pg-border-strong)] bg-[var(--pg-raised)]"
      >
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={customLabel}
          className="h-8 w-8 cursor-pointer border-0 bg-transparent p-0"
        />
      </label>
    </div>
  </div>
);

interface RangeRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  onChange: (next: number) => void;
}

const RangeRow: React.FC<RangeRowProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
}) => (
  <div>
    <div className="mb-1.5 flex items-center justify-between">
      <span className="text-[12px] text-[var(--pg-text-muted)]">{label}</span>
      <span
        className="text-[12px] text-[var(--pg-text-primary)] tabular-nums"
        style={{ fontFamily: 'var(--pg-font-mono)' }}
      >
        {display}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      aria-valuetext={display}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="pg-slider"
      style={
        {
          '--attr-min': min,
          '--attr-max': max,
          '--control-value': value,
        } as React.CSSProperties
      }
    />
  </div>
);

const FONT_SIZE_MIN = 6;
const FONT_SIZE_SLIDER_MAX = 144;
const FONT_SIZE_ABS_MAX = 400;

function clampFontSize(val: number): number {
  if (!Number.isFinite(val)) return 14;
  return Math.round(Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_ABS_MAX, val)) * 10) / 10;
}

interface FontSizeControlProps {
  label: string;
  value: number;
  onChange: (next: number) => void;
}

const FontSizeControl: React.FC<FontSizeControlProps> = ({ label, value, onChange }) => {
  const displayVal = clampFontSize(value);
  const [draft, setDraft] = useState<string>(String(displayVal));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(displayVal));
    }
  }, [displayVal, focused]);

  const commitDraft = (raw: string) => {
    const parsed = parseFloat(raw.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      const clamped = clampFontSize(parsed);
      onChange(clamped);
      setDraft(String(clamped));
    } else {
      setDraft(String(displayVal));
    }
  };

  const sliderVal = Math.min(FONT_SIZE_SLIDER_MAX, Math.max(FONT_SIZE_MIN, displayVal));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[12px] text-[var(--pg-text-muted)]">{label}</span>
        <div className="inline-flex h-7 items-center rounded-[8px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-0.5">
          <button
            type="button"
            onClick={() => onChange(clampFontSize(displayVal - 1))}
            disabled={displayVal <= FONT_SIZE_MIN}
            aria-label={`${label} -`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-surface)] hover:text-[var(--pg-text-primary)] disabled:opacity-40"
          >
            <Minus className="h-3 w-3" strokeWidth={1.75} />
          </button>
          <input
            type="text"
            inputMode="decimal"
            value={draft}
            aria-label={label}
            onFocus={(e) => {
              setFocused(true);
              e.currentTarget.select();
            }}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              setFocused(false);
              commitDraft(draft);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft(draft);
                e.currentTarget.blur();
              } else if (e.key === 'Escape') {
                setDraft(String(displayVal));
                e.currentTarget.blur();
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const next = clampFontSize(displayVal + (e.shiftKey ? 5 : 1));
                onChange(next);
                setDraft(String(next));
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = clampFontSize(displayVal - (e.shiftKey ? 5 : 1));
                onChange(next);
                setDraft(String(next));
              }
            }}
            className="w-11 bg-transparent text-center text-[12px] text-[var(--pg-text-primary)] tabular-nums outline-none"
            style={{ fontFamily: 'var(--pg-font-mono)' }}
          />
          <span
            className="pr-1 text-[11px] text-[var(--pg-text-muted)]"
            style={{ fontFamily: 'var(--pg-font-mono)' }}
          >
            px
          </span>
          <button
            type="button"
            onClick={() => onChange(clampFontSize(displayVal + 1))}
            disabled={displayVal >= FONT_SIZE_ABS_MAX}
            aria-label={`${label} +`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[6px] text-[var(--pg-text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--pg-surface)] hover:text-[var(--pg-text-primary)] disabled:opacity-40"
          >
            <Plus className="h-3 w-3" strokeWidth={1.75} />
          </button>
        </div>
      </div>
      <input
        type="range"
        min={FONT_SIZE_MIN}
        max={FONT_SIZE_SLIDER_MAX}
        step={0.5}
        value={sliderVal}
        aria-label={label}
        aria-valuetext={`${displayVal} px`}
        onChange={(e) => onChange(clampFontSize(parseFloat(e.target.value)))}
        className="pg-slider"
        style={
          {
            '--attr-min': FONT_SIZE_MIN,
            '--attr-max': FONT_SIZE_SLIDER_MAX,
            '--control-value': sliderVal,
          } as React.CSSProperties
        }
      />
    </div>
  );
};

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  activeTool,
  shapeVariant,
  selectedAnnotation,
  defaults,
  activePageTextStatus,
  onScanActivePageOcr,
  onChangeDefaults,
  onUpdateSelected,
  onInsertMathSymbol,
  onDeleteSelected,
  onSelectShapeVariant,
  onOpenSignatureModal,
}) => {
  const { t } = useI18n();

  if (!selectedAnnotation && activeTool === 'select') {
    return null;
  }

  const labelCls = 'mb-2 block text-[12px] text-[var(--pg-text-muted)]';

  const renderTextControls = (
    fontSize: number,
    fontFamily: FontFamily,
    color: string,
    align: TextAlign,
    bold: boolean,
    italic: boolean,
    backgroundColor: string | undefined,
    onChange: (patch: {
      fontSize?: number;
      fontFamily?: FontFamily;
      color?: string;
      align?: TextAlign;
      bold?: boolean;
      italic?: boolean;
      backgroundColor?: string | undefined;
    }) => void,
  ) => (
    <div className="space-y-5">
      <FontPicker
        value={fontFamily}
        matchedFontId={
          selectedAnnotation?.type === 'text'
            ? selectedAnnotation.originalSpan?.matchedFontId
            : undefined
        }
        onChange={(nextFont) => onChange({ fontFamily: nextFont })}
      />

      <FontSizeControl
        label={t('properties.fontSize')}
        value={fontSize}
        onChange={(next) => onChange({ fontSize: next })}
      />

      <SwatchPicker
        label={t('properties.color')}
        value={color}
        swatches={INK_SWATCHES}
        customLabel={t('properties.customColor')}
        onChange={(next) => onChange({ color: next })}
      />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className={labelCls}>{t('properties.textStyle')}</span>
          <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-1">
            <button
              type="button"
              onClick={() => onChange({ bold: !bold })}
              title={t('properties.bold')}
              aria-label={t('properties.bold')}
              aria-pressed={bold}
              className={`inline-flex h-7 items-center justify-center rounded-[6px] transition-[background-color,color] duration-150 ${
                bold
                  ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                  : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              <Bold className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => onChange({ italic: !italic })}
              title={t('properties.italic')}
              aria-label={t('properties.italic')}
              aria-pressed={italic}
              className={`inline-flex h-7 items-center justify-center rounded-[6px] transition-[background-color,color] duration-150 ${
                italic
                  ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                  : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              <Italic className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div>
          <span className={labelCls}>{t('properties.alignment')}</span>
          <div className="grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-1">
            {(['left', 'center', 'right'] as TextAlign[]).map((a) => {
              const active = align === a;
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => onChange({ align: a })}
                  aria-label={a}
                  aria-pressed={active}
                  className={`inline-flex h-7 items-center justify-center rounded-[6px] transition-[background-color,color] duration-150 ${
                    active
                      ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                      : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
                  }`}
                >
                  {a === 'left' && <AlignLeft className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  {a === 'center' && (
                    <AlignCenter className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                  {a === 'right' && (
                    <AlignRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {selectedAnnotation?.type === 'text' && onInsertMathSymbol && (
        <MathSymbolBar
          defaultOpen={
            hasMathSymbols(selectedAnnotation.text) ||
            resolveFontDefinition(selectedAnnotation.fontFamily).category === 'math'
          }
          onInsertSymbol={onInsertMathSymbol}
        />
      )}

      {selectedAnnotation?.type === 'text' && (
        <div className="space-y-4 border-t border-[var(--pg-border)] pt-4">
          <div>
            <span className={labelCls}>{t('properties.textRotation')}</span>
            <div className="grid grid-cols-4 gap-1 rounded-[10px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-1">
              {([0, 90, 180, 270] as Rotation[]).map((deg) => {
                const current = selectedAnnotation.textRotation ?? 0;
                const active = current === deg;
                return (
                  <button
                    key={deg}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (current === deg) return;
                      const wasVertical = current === 90 || current === 270;
                      const willBeVertical = deg === 90 || deg === 270;
                      if (wasVertical !== willBeVertical) {
                        const cx =
                          selectedAnnotation.x + selectedAnnotation.width / 2;
                        const cy =
                          selectedAnnotation.y + selectedAnnotation.height / 2;
                        const nextW = selectedAnnotation.height;
                        const nextH = selectedAnnotation.width;
                        onUpdateSelected({
                          textRotation: deg,
                          width: nextW,
                          height: nextH,
                          x: Math.max(0, cx - nextW / 2),
                          y: Math.max(0, cy - nextH / 2),
                        });
                      } else {
                        onUpdateSelected({ textRotation: deg });
                      }
                    }}
                    className={`h-7 rounded-[6px] text-[11px] font-medium tabular-nums transition-[background-color,color] duration-150 ${
                      active
                        ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                        : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
                    }`}
                    style={{ fontFamily: 'var(--pg-font-mono)' }}
                  >
                    {deg}°
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2 text-[13px] text-[var(--pg-text-secondary)]">
            <span>{t('properties.backgroundPatch')}</span>
            <input
              type="checkbox"
              checked={Boolean(backgroundColor && backgroundColor !== 'transparent')}
              onChange={(e) =>
                onChange({
                  backgroundColor: e.target.checked ? '#ffffff' : undefined,
                })
              }
              className="h-4 w-4 cursor-pointer rounded border-[var(--pg-border-strong)]"
            />
          </label>

          {backgroundColor && backgroundColor !== 'transparent' && (
            <SwatchPicker
              label={t('properties.patchColor')}
              value={backgroundColor}
              swatches={PATCH_SWATCHES}
              customLabel={t('properties.customColor')}
              onChange={(next) => onChange({ backgroundColor: next })}
            />
          )}
        </div>
      )}
    </div>
  );

  return (
    <aside
      data-properties-panel="true"
      className="flex w-64 shrink-0 flex-col border-l border-[var(--pg-border)] bg-[var(--pg-shell)] select-none"
    >
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--pg-border)] px-4">
        <span className="text-[13px] font-medium text-[var(--pg-text-primary)]">
          {selectedAnnotation
            ? t('properties.selection')
            : t('properties.toolDefaults', { tool: t(`tools.${activeTool}`) })}
        </span>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {selectedAnnotation?.type === 'text' &&
          renderTextControls(
            selectedAnnotation.fontSize,
            selectedAnnotation.fontFamily ?? 'sans',
            selectedAnnotation.color,
            selectedAnnotation.align,
            selectedAnnotation.bold,
            selectedAnnotation.italic ?? false,
            selectedAnnotation.backgroundColor,
            (patch) => onUpdateSelected(patch),
          )}

        {!selectedAnnotation &&
          activeTool === 'text' &&
          renderTextControls(
            defaults.fontSize,
            defaults.fontFamily,
            defaults.textColor,
            defaults.textAlign,
            defaults.textBold,
            defaults.textItalic,
            undefined,
            (patch) =>
              onChangeDefaults({
                ...(patch.fontSize !== undefined ? { fontSize: patch.fontSize } : {}),
                ...(patch.fontFamily !== undefined ? { fontFamily: patch.fontFamily } : {}),
                ...(patch.color !== undefined ? { textColor: patch.color } : {}),
                ...(patch.align !== undefined ? { textAlign: patch.align } : {}),
                ...(patch.bold !== undefined ? { textBold: patch.bold } : {}),
                ...(patch.italic !== undefined ? { textItalic: patch.italic } : {}),
              }),
          )}

        {!selectedAnnotation && activeTool === 'smartText' && (
          <div className="space-y-3">
            <p className="rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface)] p-3.5 text-[12px] leading-[1.55] text-[var(--pg-text-secondary)]">
              {t('properties.smartTextHint')}
            </p>

            {activePageTextStatus && (
              <p className="px-0.5 text-[12px] leading-[1.45] text-[var(--pg-text-muted)]">
                {activePageTextStatus.isScanning
                  ? t('properties.scanningOcr')
                  : activePageTextStatus.totalCount > 0
                    ? t('properties.detectedSpansCount', {
                        count: activePageTextStatus.totalCount,
                      })
                    : t('properties.noTextDetected')}
              </p>
            )}

            {isTauriEnv() && onScanActivePageOcr && (
              <button
                type="button"
                disabled={Boolean(activePageTextStatus?.isScanning)}
                onClick={onScanActivePageOcr}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-3 text-[13px] font-medium text-[var(--pg-text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-hover)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {activePageTextStatus?.isScanning ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--pg-accent)]" strokeWidth={1.75} />
                ) : (
                  <ScanText className="h-4 w-4" strokeWidth={1.5} />
                )}
                <span>
                  {activePageTextStatus?.isScanning
                    ? t('properties.scanningOcr')
                    : t('properties.scanOcrButton')}
                </span>
              </button>
            )}
          </div>
        )}

        {(selectedAnnotation?.type === 'highlight' ||
          (!selectedAnnotation && activeTool === 'highlight')) && (
          <div className="space-y-5">
            <SwatchPicker
              label={t('properties.color')}
              value={
                selectedAnnotation?.type === 'highlight'
                  ? selectedAnnotation.fillColor
                  : defaults.highlightColor
              }
              swatches={HIGHLIGHT_SWATCHES}
              customLabel={t('properties.customColor')}
              onChange={(color) => {
                if (selectedAnnotation?.type === 'highlight') {
                  onUpdateSelected({ fillColor: color });
                } else {
                  onChangeDefaults({ highlightColor: color });
                }
              }}
            />
            <RangeRow
              label={t('properties.opacity')}
              min={0.15}
              max={0.75}
              step={0.05}
              value={
                selectedAnnotation?.type === 'highlight'
                  ? selectedAnnotation.opacity
                  : defaults.highlightOpacity
              }
              display={`${Math.round(
                (selectedAnnotation?.type === 'highlight'
                  ? selectedAnnotation.opacity
                  : defaults.highlightOpacity) * 100,
              )}%`}
              onChange={(opacity) => {
                if (selectedAnnotation?.type === 'highlight') {
                  onUpdateSelected({ opacity });
                } else {
                  onChangeDefaults({ highlightOpacity: opacity });
                }
              }}
            />
          </div>
        )}

        {(selectedAnnotation?.type === 'rect' ||
          selectedAnnotation?.type === 'whiteout' ||
          (!selectedAnnotation &&
            (activeTool === 'rect' ||
              activeTool === 'whiteout' ||
              activeTool === 'line' ||
              activeTool === 'arrow'))) && (
          <div className="space-y-5">
            {!selectedAnnotation && (
              <div>
                <span className={labelCls}>{t('properties.shapeVariant')}</span>
                <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--pg-border)] bg-[var(--pg-raised)] p-1">
                  {(['rect', 'line', 'arrow', 'whiteout'] as ShapeVariant[]).map((v) => {
                    const active = shapeVariant === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectShapeVariant(v)}
                        className={`h-7 rounded-[6px] px-2 text-[12px] font-medium transition-[background-color,color] duration-150 ${
                          active
                            ? 'bg-[var(--pg-surface)] text-[var(--pg-text-primary)]'
                            : 'text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)]'
                        }`}
                      >
                        {t(`tools.${v}`)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedAnnotation?.type === 'whiteout' ||
            (!selectedAnnotation && activeTool === 'whiteout') ? (
              <>
                <p className="text-xs leading-relaxed text-[var(--pg-text-muted)]">
                  {t('properties.whiteoutHint')}
                </p>
                <SwatchPicker
                  label={t('properties.patchColor')}
                  value={
                    selectedAnnotation?.type === 'whiteout'
                      ? selectedAnnotation.fillColor
                      : defaults.whiteoutColor
                  }
                  swatches={PATCH_SWATCHES}
                  customLabel={t('properties.customColor')}
                  onChange={(color) => {
                    if (selectedAnnotation?.type === 'whiteout') {
                      onUpdateSelected({ fillColor: color });
                    } else {
                      onChangeDefaults({ whiteoutColor: color });
                    }
                  }}
                />
              </>
            ) : (
              <>
                <SwatchPicker
                  label={t('properties.strokeColor')}
                  value={
                    selectedAnnotation?.type === 'rect'
                      ? selectedAnnotation.strokeColor
                      : defaults.strokeColor
                  }
                  swatches={INK_SWATCHES}
                  customLabel={t('properties.customColor')}
                  onChange={(color) => {
                    if (selectedAnnotation?.type === 'rect') {
                      onUpdateSelected({ strokeColor: color });
                    } else {
                      onChangeDefaults({ strokeColor: color });
                    }
                  }}
                />
                <RangeRow
                  label={t('properties.strokeWidth')}
                  min={1}
                  max={12}
                  step={0.5}
                  value={
                    selectedAnnotation?.type === 'rect'
                      ? selectedAnnotation.strokeWidth
                      : defaults.strokeWidth
                  }
                  display={`${
                    selectedAnnotation?.type === 'rect'
                      ? selectedAnnotation.strokeWidth
                      : defaults.strokeWidth
                  } px`}
                  onChange={(strokeWidth) => {
                    if (selectedAnnotation?.type === 'rect') {
                      onUpdateSelected({ strokeWidth });
                    } else {
                      onChangeDefaults({ strokeWidth });
                    }
                  }}
                />
              </>
            )}
          </div>
        )}

        {(selectedAnnotation?.type === 'line' ||
          selectedAnnotation?.type === 'arrow') && (
          <div className="space-y-5">
            <SwatchPicker
              label={t('properties.strokeColor')}
              value={selectedAnnotation.color}
              swatches={INK_SWATCHES}
              customLabel={t('properties.customColor')}
              onChange={(color) => onUpdateSelected({ color })}
            />
            <RangeRow
              label={t('properties.strokeWidth')}
              min={1}
              max={12}
              step={0.5}
              value={selectedAnnotation.strokeWidth}
              display={`${selectedAnnotation.strokeWidth} px`}
              onChange={(strokeWidth) => onUpdateSelected({ strokeWidth })}
            />
          </div>
        )}

        {(selectedAnnotation?.type === 'draw' ||
          (!selectedAnnotation && activeTool === 'draw')) && (
          <div className="space-y-5">
            <SwatchPicker
              label={t('properties.color')}
              value={
                selectedAnnotation?.type === 'draw'
                  ? selectedAnnotation.color
                  : defaults.drawColor
              }
              swatches={INK_SWATCHES}
              customLabel={t('properties.customColor')}
              onChange={(color) => {
                if (selectedAnnotation?.type === 'draw') {
                  onUpdateSelected({ color });
                } else {
                  onChangeDefaults({ drawColor: color });
                }
              }}
            />
            <RangeRow
              label={t('properties.strokeWidth')}
              min={1}
              max={12}
              step={0.5}
              value={
                selectedAnnotation?.type === 'draw'
                  ? selectedAnnotation.strokeWidth
                  : defaults.drawWidth
              }
              display={`${
                selectedAnnotation?.type === 'draw'
                  ? selectedAnnotation.strokeWidth
                  : defaults.drawWidth
              } px`}
              onChange={(strokeWidth) => {
                if (selectedAnnotation?.type === 'draw') {
                  onUpdateSelected({ strokeWidth });
                } else {
                  onChangeDefaults({ drawWidth: strokeWidth });
                }
              }}
            />
          </div>
        )}

        {!selectedAnnotation && activeTool === 'signature' && (
          <div className="space-y-3">
            <p className="rounded-xl border border-[var(--pg-border)] bg-[var(--pg-surface)] p-3.5 text-[12px] leading-[1.55] text-[var(--pg-text-secondary)]">
              {t('properties.signatureHint')}
            </p>
            <button
              type="button"
              onClick={onOpenSignatureModal}
              className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-raised)] px-3 text-[13px] font-medium text-[var(--pg-text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--pg-hover)] active:scale-[0.98]"
            >
              <PenLine className="h-4 w-4" strokeWidth={1.5} />
              <span>{t('properties.changeSignature')}</span>
            </button>
          </div>
        )}
      </div>

      {selectedAnnotation && (
        <div className="border-t border-[var(--pg-border)] p-4">
          <button
            type="button"
            onClick={onDeleteSelected}
            className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[var(--pg-danger-soft)] px-3 text-[13px] font-medium text-[var(--pg-danger)] transition-[opacity,transform] duration-150 hover:opacity-90 active:scale-[0.98]"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            <span>{t('properties.deleteObject')}</span>
          </button>
        </div>
      )}
    </aside>
  );
};
