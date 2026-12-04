import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  PenLine,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n';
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
  onChangeDefaults: (patch: Partial<ToolDefaults>) => void;
  onUpdateSelected: (patch: Partial<Annotation>) => void;
  onDeleteSelected: () => void;
  onSelectShapeVariant: (variant: ShapeVariant) => void;
  onOpenSignatureModal: () => void;
}

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  activeTool,
  shapeVariant,
  selectedAnnotation,
  defaults,
  onChangeDefaults,
  onUpdateSelected,
  onDeleteSelected,
  onSelectShapeVariant,
  onOpenSignatureModal,
}) => {
  const { t } = useI18n();

  if (!selectedAnnotation && activeTool === 'select') {
    return null;
  }

  const labelCls =
    'mb-1 block text-[11px] font-medium text-zinc-500 dark:text-zinc-400';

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
    <div className="space-y-3">
      <div>
        <label className={labelCls}>{t('properties.fontFamily')}</label>
        <div className="grid grid-cols-3 gap-1">
          {(['sans', 'serif', 'mono'] as FontFamily[]).map((fam) => (
            <button
              key={fam}
              type="button"
              onClick={() => onChange({ fontFamily: fam })}
              className={`rounded border py-1 text-[11px] font-medium ${
                fontFamily === fam
                  ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                  : 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400'
              }`}
            >
              {t(
                fam === 'sans'
                  ? 'properties.fontSans'
                  : fam === 'serif'
                    ? 'properties.fontSerif'
                    : 'properties.fontMono',
              )}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={labelCls}>{t('properties.fontSize')}</label>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={8}
            max={48}
            value={fontSize}
            onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
            className="flex-1 accent-indigo-600"
          />
          <span className="w-8 text-right text-xs tabular-nums text-zinc-700 dark:text-zinc-200">
            {fontSize}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-1.5">
        <div>
          <label className={labelCls}>{t('properties.color')}</label>
          <input
            type="color"
            value={color}
            onChange={(e) => onChange({ color: e.target.value })}
            className="h-7 w-10 cursor-pointer rounded border border-zinc-300 bg-transparent dark:border-zinc-700"
          />
        </div>

        <div>
          <label className={labelCls}>{t('properties.bold')}</label>
          <button
            type="button"
            onClick={() => onChange({ bold: !bold })}
            className={`inline-flex h-7 w-7 items-center justify-center rounded border text-xs ${
              bold
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
        </div>

        <div>
          <label className={labelCls}>{t('properties.italic')}</label>
          <button
            type="button"
            onClick={() => onChange({ italic: !italic })}
            className={`inline-flex h-7 w-7 items-center justify-center rounded border text-xs ${
              italic
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
        </div>

        <div>
          <label className={labelCls}>{t('properties.alignment')}</label>
          <div className="flex rounded border border-zinc-300 dark:border-zinc-700">
            {(['left', 'center', 'right'] as TextAlign[]).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => onChange({ align: a })}
                className={`p-1.5 ${
                  align === a
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {a === 'left' && <AlignLeft className="h-3 w-3" />}
                {a === 'center' && <AlignCenter className="h-3 w-3" />}
                {a === 'right' && <AlignRight className="h-3 w-3" />}
              </button>
            ))}
          </div>
        </div>
      </div>

      {selectedAnnotation?.type === 'text' && (
        <div className="space-y-2.5 border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
          <div>
            <label className={labelCls}>{t('properties.textRotation')}</label>
            <div className="grid grid-cols-4 gap-1">
              {([0, 90, 180, 270] as Rotation[]).map((deg) => {
                const current = selectedAnnotation.textRotation ?? 0;
                return (
                  <button
                    key={deg}
                    type="button"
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
                    className={`rounded border py-1 text-[11px] font-medium ${
                      current === deg
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                        : 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400'
                    }`}
                  >
                    {deg}°
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-700 dark:text-zinc-300">
              {t('properties.backgroundPatch')}
            </span>
            <input
              type="checkbox"
              checked={Boolean(backgroundColor && backgroundColor !== 'transparent')}
              onChange={(e) =>
                onChange({
                  backgroundColor: e.target.checked ? '#ffffff' : undefined,
                })
              }
              className="h-3.5 w-3.5 accent-indigo-600"
            />
          </div>
          {backgroundColor && backgroundColor !== 'transparent' && (
            <div className="mt-2 flex items-center justify-between">
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('properties.patchColor')}
              </span>
              <input
                type="color"
                value={backgroundColor}
                onChange={(e) => onChange({ backgroundColor: e.target.value })}
                className="h-6 w-10 cursor-pointer rounded border border-zinc-300 bg-transparent dark:border-zinc-700"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <aside
      data-properties-panel="true"
      className="flex w-60 shrink-0 flex-col border-l border-zinc-200 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="mb-3 flex items-center justify-between border-b border-zinc-200 pb-2 dark:border-zinc-800">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          {selectedAnnotation
            ? t('properties.selection')
            : t('properties.toolDefaults', { tool: t(`tools.${activeTool}`) })}
        </span>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto">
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

        {!selectedAnnotation && activeTool === 'text' &&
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
          <p className="rounded-lg bg-indigo-500/10 p-2.5 text-xs leading-relaxed text-indigo-700 dark:text-indigo-300">
            {t('properties.smartTextHint')}
          </p>
        )}

        {(selectedAnnotation?.type === 'highlight' ||
          (!selectedAnnotation && activeTool === 'highlight')) && (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>{t('properties.color')}</label>
              <input
                type="color"
                value={
                  selectedAnnotation?.type === 'highlight'
                    ? selectedAnnotation.fillColor
                    : defaults.highlightColor
                }
                onChange={(e) => {
                  if (selectedAnnotation?.type === 'highlight') {
                    onUpdateSelected({ fillColor: e.target.value });
                  } else {
                    onChangeDefaults({ highlightColor: e.target.value });
                  }
                }}
                className="h-7 w-12 cursor-pointer rounded border border-zinc-300 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className={labelCls}>{t('properties.opacity')}</label>
              <input
                type="range"
                min={0.15}
                max={0.75}
                step={0.05}
                value={
                  selectedAnnotation?.type === 'highlight'
                    ? selectedAnnotation.opacity
                    : defaults.highlightOpacity
                }
                onChange={(e) => {
                  const opacity = parseFloat(e.target.value);
                  if (selectedAnnotation?.type === 'highlight') {
                    onUpdateSelected({ opacity });
                  } else {
                    onChangeDefaults({ highlightOpacity: opacity });
                  }
                }}
                className="w-full accent-indigo-600"
              />
            </div>
          </div>
        )}

        {(selectedAnnotation?.type === 'rect' ||
          selectedAnnotation?.type === 'whiteout' ||
          (!selectedAnnotation &&
            (activeTool === 'rect' ||
              activeTool === 'whiteout' ||
              activeTool === 'line' ||
              activeTool === 'arrow'))) && (
          <div className="space-y-3">
            {!selectedAnnotation && (
              <div>
                <label className={labelCls}>{t('properties.shapeVariant')}</label>
                <div className="grid grid-cols-2 gap-1">
                  {(['rect', 'line', 'arrow', 'whiteout'] as ShapeVariant[]).map(
                    (v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => onSelectShapeVariant(v)}
                        className={`rounded border px-2 py-1 text-[11px] font-medium ${
                          shapeVariant === v
                            ? 'border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                            : 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-400'
                        }`}
                      >
                        {t(`tools.${v}`)}
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}

            {(selectedAnnotation?.type === 'whiteout' ||
              (!selectedAnnotation && activeTool === 'whiteout')) ? (
              <div>
                <label className={labelCls}>{t('properties.patchColor')}</label>
                <input
                  type="color"
                  value={
                    selectedAnnotation?.type === 'whiteout'
                      ? selectedAnnotation.fillColor
                      : defaults.whiteoutColor
                  }
                  onChange={(e) => {
                    if (selectedAnnotation?.type === 'whiteout') {
                      onUpdateSelected({ fillColor: e.target.value });
                    } else {
                      onChangeDefaults({ whiteoutColor: e.target.value });
                    }
                  }}
                  className="h-7 w-12 cursor-pointer rounded border border-zinc-300 dark:border-zinc-700"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className={labelCls}>{t('properties.strokeColor')}</label>
                  <input
                    type="color"
                    value={
                      selectedAnnotation?.type === 'rect'
                        ? selectedAnnotation.strokeColor
                        : defaults.strokeColor
                    }
                    onChange={(e) => {
                      if (selectedAnnotation?.type === 'rect') {
                        onUpdateSelected({ strokeColor: e.target.value });
                      } else {
                        onChangeDefaults({ strokeColor: e.target.value });
                      }
                    }}
                    className="h-7 w-12 cursor-pointer rounded border border-zinc-300 dark:border-zinc-700"
                  />
                </div>
                <div>
                  <label className={labelCls}>{t('properties.strokeWidth')}</label>
                  <input
                    type="range"
                    min={1}
                    max={12}
                    step={0.5}
                    value={
                      selectedAnnotation?.type === 'rect'
                        ? selectedAnnotation.strokeWidth
                        : defaults.strokeWidth
                    }
                    onChange={(e) => {
                      const strokeWidth = parseFloat(e.target.value);
                      if (selectedAnnotation?.type === 'rect') {
                        onUpdateSelected({ strokeWidth });
                      } else {
                        onChangeDefaults({ strokeWidth });
                      }
                    }}
                    className="w-full accent-indigo-600"
                  />
                </div>
              </>
            )}
          </div>
        )}

        {(selectedAnnotation?.type === 'line' ||
          selectedAnnotation?.type === 'arrow') && (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>{t('properties.strokeColor')}</label>
              <input
                type="color"
                value={selectedAnnotation.color}
                onChange={(e) => onUpdateSelected({ color: e.target.value })}
                className="h-7 w-12 cursor-pointer rounded border border-zinc-300 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className={labelCls}>{t('properties.strokeWidth')}</label>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={selectedAnnotation.strokeWidth}
                onChange={(e) =>
                  onUpdateSelected({ strokeWidth: parseFloat(e.target.value) })
                }
                className="w-full accent-indigo-600"
              />
            </div>
          </div>
        )}

        {(selectedAnnotation?.type === 'draw' ||
          (!selectedAnnotation && activeTool === 'draw')) && (
          <div className="space-y-3">
            <div>
              <label className={labelCls}>{t('properties.color')}</label>
              <input
                type="color"
                value={
                  selectedAnnotation?.type === 'draw'
                    ? selectedAnnotation.color
                    : defaults.drawColor
                }
                onChange={(e) => {
                  if (selectedAnnotation?.type === 'draw') {
                    onUpdateSelected({ color: e.target.value });
                  } else {
                    onChangeDefaults({ drawColor: e.target.value });
                  }
                }}
                className="h-7 w-12 cursor-pointer rounded border border-zinc-300 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className={labelCls}>{t('properties.strokeWidth')}</label>
              <input
                type="range"
                min={1}
                max={12}
                step={0.5}
                value={
                  selectedAnnotation?.type === 'draw'
                    ? selectedAnnotation.strokeWidth
                    : defaults.drawWidth
                }
                onChange={(e) => {
                  const strokeWidth = parseFloat(e.target.value);
                  if (selectedAnnotation?.type === 'draw') {
                    onUpdateSelected({ strokeWidth });
                  } else {
                    onChangeDefaults({ drawWidth: strokeWidth });
                  }
                }}
                className="w-full accent-indigo-600"
              />
            </div>
          </div>
        )}

        {!selectedAnnotation && activeTool === 'signature' && (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t('properties.signatureHint')}
            </p>
            <button
              type="button"
              onClick={onOpenSignatureModal}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <PenLine className="h-3.5 w-3.5" />
              <span>{t('properties.changeSignature')}</span>
            </button>
          </div>
        )}
      </div>

      {selectedAnnotation && (
        <button
          type="button"
          onClick={onDeleteSelected}
          className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-400"
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>{t('properties.deleteObject')}</span>
        </button>
      )}
    </aside>
  );
};
