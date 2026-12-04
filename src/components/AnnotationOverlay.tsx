import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import {
  calibrateInlineFontSize,
  measureCssTextWidth,
  sampleCanvasBackgroundColor,
  sampleCanvasTextColor,
} from '../lib/pdfViewer';
import {
  filterUnownedTextSpans,
  findExistingSpanAnnotation,
  resolveDoubleClickTarget,
} from '../lib/textEditHelpers';
import type {
  Annotation,
  DrawPoint,
  FontFamily,
  TextAnnotation,
  TextSpanBox,
  ToolDefaults,
  ToolType,
} from '../types/pdf';

function cssFontFamily(family: FontFamily = 'sans'): string {
  if (family === 'serif') return '"Noto Serif", Georgia, serif';
  if (family === 'mono') return '"Noto Sans Mono", monospace';
  return '"Noto Sans", -apple-system, BlinkMacSystemFont, sans-serif';
}

interface AnnotationOverlayProps {
  pageId: string;
  visualWidth: number;
  visualHeight: number;
  zoom: number;
  dpr: number;
  activeTool: ToolType;
  defaults: ToolDefaults;
  annotations: Annotation[];
  selectedAnnotationId: string | null;
  activeSignature: { id?: string; dataUrl: string } | null;
  textSpans: TextSpanBox[];
  pdfCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (ann: Annotation) => void;
  onUpdateAnnotation: (
    id: string,
    patch: Partial<Annotation>,
    recordHistory?: boolean,
  ) => void;
  onDiscardDirectEdit?: (id: string) => void;
  onRequestSignatureModal: () => void;
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const AnnotationOverlay: React.FC<AnnotationOverlayProps> = ({
  pageId,
  visualWidth,
  visualHeight,
  zoom,
  dpr,
  activeTool,
  defaults,
  annotations,
  selectedAnnotationId,
  activeSignature,
  textSpans,
  pdfCanvasRef,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDiscardDirectEdit,
  onRequestSignatureModal,
}) => {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const textEditRecordedRef = useRef(false);
  const freshDirectEditIdRef = useRef<string | null>(null);
  const pendingSpanIdRef = useRef<string | null>(null);
  const [hoveredSpanId, setHoveredSpanId] = useState<string | null>(null);

  useEffect(() => {
    textEditRecordedRef.current = false;
  }, [editingTextId]);

  useEffect(() => {
    pendingSpanIdRef.current = null;
    if (editingTextId && !annotations.some((a) => a.id === editingTextId)) {
      setEditingTextId(null);
    }
  }, [annotations, editingTextId]);

  // Drag-to-create state
  const [draftBox, setDraftBox] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Live freehand points in unscaled PDF points
  const liveStrokeRef = useRef<DrawPoint[]>([]);
  const isDrawingRef = useRef(false);

  // Drag/resize existing annotation state
  const interactionRef = useRef<
    | {
        mode: 'move';
        annId: string;
        pointerId: number;
        startX: number;
        startY: number;
        origAnn: Annotation;
        hasMoved: boolean;
        recordedHistory: boolean;
      }
    | {
        mode: 'resize';
        annId: string;
        handle: ResizeHandle;
        startX: number;
        startY: number;
        origBox: { x: number; y: number; width: number; height: number };
        recordedHistory: boolean;
      }
    | {
        mode: 'endpoint';
        annId: string;
        end: 'start' | 'end';
        recordedHistory: boolean;
      }
    | null
  >(null);

  const cssWidth = visualWidth * zoom;
  const cssHeight = visualHeight * zoom;

  const toPdfPoint = (clientX: number, clientY: number) => {
    const rect = containerRef.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(visualWidth, (clientX - rect.left) / zoom)),
      y: Math.max(0, Math.min(visualHeight, (clientY - rect.top) / zoom)),
    };
  };

  // Clear live draw canvas when zoom/dimensions change
  useEffect(() => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
    canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
  }, [cssWidth, cssHeight, dpr]);

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    if (activeTool === 'select') {
      if (e.target === containerRef.current || (e.target as HTMLElement).dataset.bgLayer === 'true') {
        onSelectAnnotation(null);
        setEditingTextId(null);
      }
      return;
    }

    if (activeTool === 'smartText') {
      const pt = toPdfPoint(e.clientX, e.clientY);
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    const pt = toPdfPoint(e.clientX, e.clientY);

    if (activeTool === 'text') {
      const id = uid('txt');
      const newText: TextAnnotation = {
        id,
        pageId,
        type: 'text',
        x: Math.min(pt.x, Math.max(0, visualWidth - 160)),
        y: Math.min(pt.y, Math.max(0, visualHeight - 36)),
        width: 170,
        height: 36,
        text: '',
        fontSize: defaults.fontSize,
        fontFamily: defaults.fontFamily,
        color: defaults.textColor,
        align: defaults.textAlign,
        bold: defaults.textBold,
        italic: defaults.textItalic,
      };
      onAddAnnotation(newText);
      setEditingTextId(id);
      return;
    }

    if (activeTool === 'signature') {
      if (!activeSignature) {
        onRequestSignatureModal();
        return;
      }
      const w = 150;
      const h = 58;
      onAddAnnotation({
        id: uid('sig'),
        pageId,
        type: 'signature',
        x: Math.max(0, Math.min(visualWidth - w, pt.x - w / 2)),
        y: Math.max(0, Math.min(visualHeight - h, pt.y - h / 2)),
        width: w,
        height: h,
        dataUrl: activeSignature.dataUrl,
        signatureId: activeSignature.id,
      });
      return;
    }

    if (activeTool === 'draw') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      liveStrokeRef.current = [pt];
      const canvas = drawCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr * zoom, dpr * zoom);
        ctx.strokeStyle = defaults.drawColor;
        ctx.lineWidth = defaults.drawWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.restore();
      }
      return;
    }

    // Highlight / Rect / Whiteout / Line / Arrow
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraftBox({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toPdfPoint(e.clientX, e.clientY);

    if (interactionRef.current) {
      const act = interactionRef.current;
      if (act.mode === 'move') {
        const dx = pt.x - act.startX;
        const dy = pt.y - act.startY;
        if (!act.hasMoved) {
          if (Math.hypot(dx, dy) < 2) return;
          act.hasMoved = true;
          try {
            containerRef.current?.setPointerCapture(act.pointerId);
          } catch {
            // ignore if pointer was already released
          }
        }
        const shouldRecord = !act.recordedHistory;
        if (shouldRecord) act.recordedHistory = true;
        const orig = act.origAnn;
        if (orig.type === 'line' || orig.type === 'arrow') {
          onUpdateAnnotation(
            act.annId,
            {
              x1: orig.x1 + dx,
              y1: orig.y1 + dy,
              x2: orig.x2 + dx,
              y2: orig.y2 + dy,
            },
            shouldRecord,
          );
        } else if (orig.type === 'draw') {
          onUpdateAnnotation(
            act.annId,
            {
              points: orig.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
            },
            shouldRecord,
          );
        } else if (
          orig.type === 'text' ||
          orig.type === 'highlight' ||
          orig.type === 'rect' ||
          orig.type === 'whiteout' ||
          orig.type === 'signature'
        ) {
          onUpdateAnnotation(
            act.annId,
            {
              x: Math.max(0, Math.min(visualWidth - orig.width, orig.x + dx)),
              y: Math.max(0, Math.min(visualHeight - orig.height, orig.y + dy)),
            },
            shouldRecord,
          );
        }
      } else if (act.mode === 'resize') {
        const shouldRecord = !act.recordedHistory;
        if (shouldRecord) act.recordedHistory = true;
        const dx = pt.x - act.startX;
        const dy = pt.y - act.startY;
        let { x, y, width, height } = act.origBox;
        const h = act.handle;
        if (h.includes('e')) width = Math.max(18, width + dx);
        if (h.includes('s')) height = Math.max(16, height + dy);
        if (h.includes('w')) {
          const nextW = Math.max(18, width - dx);
          x += width - nextW;
          width = nextW;
        }
        if (h.includes('n')) {
          const nextH = Math.max(16, height - dy);
          y += height - nextH;
          height = nextH;
        }
        onUpdateAnnotation(act.annId, { x, y, width, height }, shouldRecord);
      } else if (act.mode === 'endpoint') {
        const shouldRecord = !act.recordedHistory;
        if (shouldRecord) act.recordedHistory = true;
        onUpdateAnnotation(
          act.annId,
          act.end === 'start' ? { x1: pt.x, y1: pt.y } : { x2: pt.x, y2: pt.y },
          shouldRecord,
        );
      }
      return;
    }

    if (isDrawingRef.current && activeTool === 'draw') {
      const pts = liveStrokeRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
        pts.push(pt);
        const canvas = drawCanvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas!.width, canvas!.height);
          ctx.save();
          ctx.scale(dpr * zoom, dpr * zoom);
          ctx.strokeStyle = defaults.drawColor;
          ctx.lineWidth = defaults.drawWidth;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i += 1) {
            ctx.lineTo(pts[i].x, pts[i].y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
      return;
    }

    if (draftBox) {
      setDraftBox({ ...draftBox, x2: pt.x, y2: pt.y });
    }
  };

  const handleSurfacePointerUp = () => {
    if (interactionRef.current) {
      interactionRef.current = null;
      return;
    }

    if (isDrawingRef.current && activeTool === 'draw') {
      isDrawingRef.current = false;
      const canvas = drawCanvasRef.current;
      canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      const pts = liveStrokeRef.current;
      liveStrokeRef.current = [];
      if (pts.length >= 2) {
        onAddAnnotation({
          id: uid('draw'),
          pageId,
          type: 'draw',
          points: pts,
          color: defaults.drawColor,
          strokeWidth: defaults.drawWidth,
          opacity: 1,
        });
      }
      return;
    }

    if (draftBox) {
      const x = Math.min(draftBox.x1, draftBox.x2);
      const y = Math.min(draftBox.y1, draftBox.y2);
      const w = Math.abs(draftBox.x2 - draftBox.x1);
      const h = Math.abs(draftBox.y2 - draftBox.y1);

      if (activeTool === 'line' || activeTool === 'arrow') {
        if (Math.hypot(draftBox.x2 - draftBox.x1, draftBox.y2 - draftBox.y1) > 6) {
          onAddAnnotation({
            id: uid(activeTool),
            pageId,
            type: activeTool,
            x1: draftBox.x1,
            y1: draftBox.y1,
            x2: draftBox.x2,
            y2: draftBox.y2,
            color: defaults.strokeColor,
            strokeWidth: defaults.strokeWidth,
            opacity: defaults.shapeOpacity,
          });
        }
      } else if (w > 6 && h > 6) {
        if (activeTool === 'highlight') {
          onAddAnnotation({
            id: uid('hl'),
            pageId,
            type: 'highlight',
            x,
            y,
            width: w,
            height: h,
            strokeColor: 'transparent',
            fillColor: defaults.highlightColor,
            strokeWidth: 0,
            opacity: defaults.highlightOpacity,
          });
        } else if (activeTool === 'rect') {
          onAddAnnotation({
            id: uid('rect'),
            pageId,
            type: 'rect',
            x,
            y,
            width: w,
            height: h,
            strokeColor: defaults.strokeColor,
            fillColor: defaults.fillColor,
            strokeWidth: defaults.strokeWidth,
            opacity: defaults.shapeOpacity,
          });
        } else if (activeTool === 'smartText') {
          let bg = '#ffffff';
          let ink = '#111827';
          if (pdfCanvasRef.current) {
            const rectCss = {
              x: x * zoom,
              y: y * zoom,
              width: w * zoom,
              height: h * zoom,
            };
            bg = sampleCanvasBackgroundColor(pdfCanvasRef.current, rectCss, dpr);
            ink = sampleCanvasTextColor(pdfCanvasRef.current, rectCss, bg, dpr);
          }
          const id = uid('smart-region');
          onAddAnnotation({
            id,
            pageId,
            type: 'text',
            x,
            y,
            width: w,
            height: h,
            text: '',
            fontSize: Math.max(8, Math.min(36, Math.round(h * 0.72))),
            fontFamily: defaults.fontFamily,
            color: ink,
            align: 'left',
            bold: defaults.textBold,
            italic: defaults.textItalic,
            backgroundColor: bg,
          });
          setEditingTextId(id);
        } else if (activeTool === 'whiteout') {
          onAddAnnotation({
            id: uid('wo'),
            pageId,
            type: 'whiteout',
            x,
            y,
            width: w,
            height: h,
            strokeColor: 'transparent',
            fillColor: defaults.whiteoutColor,
            strokeWidth: 0,
            opacity: 1,
          });
        }
      }
      setDraftBox(null);
    }
  };

  const handleSmartSpanClick = (span: TextSpanBox) => {
    const existing = findExistingSpanAnnotation(annotations, span);
    if (existing) {
      onSelectAnnotation(existing.id);
      setEditingTextId(existing.id);
      return;
    }
    if (pendingSpanIdRef.current === span.id) return;
    pendingSpanIdRef.current = span.id;

    let bg = '#ffffff';
    let ink = '#111827';
    if (pdfCanvasRef.current) {
      const rectCss = {
        x: span.x * zoom,
        y: span.y * zoom,
        width: span.width * zoom,
        height: span.height * zoom,
      };
      bg = sampleCanvasBackgroundColor(pdfCanvasRef.current, rectCss, dpr);
      ink = sampleCanvasTextColor(pdfCanvasRef.current, rectCss, bg, dpr);
    }
    const id = uid('smart');
    const isVertical = span.textRotation === 90 || span.textRotation === 270;
    const origReadingW = isVertical ? span.height : span.width;
    const calibratedSize = calibrateInlineFontSize(
      span.text,
      span.fontSize,
      origReadingW,
      span.fontFamily,
      span.bold,
      span.italic,
    );
    const measuredW = measureCssTextWidth(
      span.text,
      calibratedSize,
      span.fontFamily,
      span.bold,
      span.italic,
    );
    const neededReadingW = Math.max(origReadingW, measuredW + 2);
    const neededCrossH = Math.max(
      isVertical ? span.width : span.height,
      calibratedSize * 1.15,
    );
    const width = isVertical ? neededCrossH : neededReadingW;
    const height = isVertical ? neededReadingW : neededCrossH;
    const x = Math.max(0, Math.min(visualWidth - width, span.x));
    const y = Math.max(0, Math.min(visualHeight - height, span.y));
    freshDirectEditIdRef.current = id;
    onAddAnnotation({
      id,
      pageId,
      type: 'text',
      x,
      y,
      width,
      height,
      text: span.text,
      fontSize: calibratedSize,
      fontFamily: span.fontFamily,
      color: ink,
      align: 'left',
      bold: span.bold,
      italic: span.italic,
      backgroundColor: undefined,
      textRotation: span.textRotation,
      originalSpan: {
        pdfRect: span.pdfRect,
        visualRect: {
          x: span.x,
          y: span.y,
          width: span.width,
          height: span.height,
        },
        rawOrigins: span.rawOrigins,
        maskColor: bg,
        originalText: span.text,
      },
    });
    setEditingTextId(id);
  };

  const handleSurfaceDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (activeTool !== 'select') return;
    const pt = toPdfPoint(e.clientX, e.clientY);
    const target = resolveDoubleClickTarget(annotations, textSpans, pt);
    if (!target) return;
    e.stopPropagation();
    if (target.kind === 'existing') {
      onSelectAnnotation(target.annotation.id);
      setEditingTextId(target.annotation.id);
    } else {
      handleSmartSpanClick(target.span);
    }
  };

  const startMove = (e: React.PointerEvent, ann: Annotation) => {
    if (activeTool !== 'select' || editingTextId === ann.id) return;
    e.stopPropagation();
    onSelectAnnotation(ann.id);
    const pt = toPdfPoint(e.clientX, e.clientY);
    interactionRef.current = {
      mode: 'move',
      annId: ann.id,
      pointerId: e.pointerId,
      startX: pt.x,
      startY: pt.y,
      origAnn: ann,
      hasMoved: false,
      recordedHistory: false,
    };
  };

  const startResize = (
    e: React.PointerEvent,
    annId: string,
    handle: ResizeHandle,
    origBox: { x: number; y: number; width: number; height: number },
  ) => {
    e.stopPropagation();
    containerRef.current?.setPointerCapture(e.pointerId);
    const pt = toPdfPoint(e.clientX, e.clientY);
    interactionRef.current = {
      mode: 'resize',
      annId,
      handle,
      startX: pt.x,
      startY: pt.y,
      origBox,
      recordedHistory: false,
    };
  };

  const renderResizeHandles = (
    annId: string,
    box: { x: number; y: number; width: number; height: number },
  ) => {
    const handles: Array<[ResizeHandle, string]> = [
      ['nw', '-top-1 -left-1 cursor-nwse-resize'],
      ['n', '-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize'],
      ['ne', '-top-1 -right-1 cursor-nesw-resize'],
      ['e', 'top-1/2 -right-1 -translate-y-1/2 cursor-ew-resize'],
      ['se', '-bottom-1 -right-1 cursor-nwse-resize'],
      ['s', '-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize'],
      ['sw', '-bottom-1 -left-1 cursor-nesw-resize'],
      ['w', 'top-1/2 -left-1 -translate-y-1/2 cursor-ew-resize'],
    ];
    return handles.map(([h, cls]) => (
      <div
        key={h}
        onPointerDown={(e) => startResize(e, annId, h, box)}
        className={`absolute h-2.5 w-2.5 rounded-full border border-indigo-600 bg-white shadow-xs ${cls}`}
      />
    ));
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handleSurfacePointerDown}
      onPointerMove={handleSurfacePointerMove}
      onPointerUp={handleSurfacePointerUp}
      onPointerCancel={handleSurfacePointerUp}
      onDoubleClick={handleSurfaceDoubleClick}
      className={`absolute inset-0 select-none ${
        activeTool === 'select'
          ? 'cursor-default'
          : activeTool === 'text'
            ? 'cursor-text'
            : activeTool === 'smartText'
              ? 'cursor-pointer'
              : 'cursor-crosshair'
      }`}
      style={{ width: cssWidth, height: cssHeight }}
    >
      {/* Vector SVG Layer for shapes, lines, arrows, and committed ink */}
      <svg
        data-bg-layer="true"
        width={cssWidth}
        height={cssHeight}
        viewBox={`0 0 ${visualWidth} ${visualHeight}`}
        className="pointer-events-none absolute inset-0"
      >
        <defs>
          <marker
            id={`arrow-${pageId}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="context-stroke" />
          </marker>
        </defs>

        {annotations.map((ann) => {
          if (ann.type === 'highlight' || ann.type === 'rect' || ann.type === 'whiteout') {
            return (
              <rect
                key={ann.id}
                x={ann.x}
                y={ann.y}
                width={ann.width}
                height={ann.height}
                fill={ann.fillColor === 'transparent' ? 'none' : ann.fillColor}
                fillOpacity={ann.opacity}
                stroke={ann.strokeWidth > 0 ? ann.strokeColor : 'none'}
                strokeWidth={ann.strokeWidth}
                strokeOpacity={ann.opacity}
              />
            );
          }
          if (ann.type === 'line' || ann.type === 'arrow') {
            return (
              <line
                key={ann.id}
                x1={ann.x1}
                y1={ann.y1}
                x2={ann.x2}
                y2={ann.y2}
                stroke={ann.color}
                strokeWidth={ann.strokeWidth}
                strokeOpacity={ann.opacity}
                strokeLinecap="round"
                markerEnd={ann.type === 'arrow' ? `url(#arrow-${pageId})` : undefined}
              />
            );
          }
          if (ann.type === 'draw' && ann.points.length >= 2) {
            const d = ann.points
              .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
              .join(' ');
            return (
              <path
                key={ann.id}
                d={d}
                fill="none"
                stroke={ann.color}
                strokeWidth={ann.strokeWidth}
                strokeOpacity={ann.opacity}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          }
          return null;
        })}

        {/* Live creation preview */}
        {draftBox && (activeTool === 'line' || activeTool === 'arrow') && (
          <line
            x1={draftBox.x1}
            y1={draftBox.y1}
            x2={draftBox.x2}
            y2={draftBox.y2}
            stroke={defaults.strokeColor}
            strokeWidth={defaults.strokeWidth}
            strokeDasharray="4 3"
          />
        )}
        {draftBox && activeTool !== 'line' && activeTool !== 'arrow' && (
          <rect
            x={Math.min(draftBox.x1, draftBox.x2)}
            y={Math.min(draftBox.y1, draftBox.y2)}
            width={Math.abs(draftBox.x2 - draftBox.x1)}
            height={Math.abs(draftBox.y2 - draftBox.y1)}
            fill={
              activeTool === 'highlight'
                ? defaults.highlightColor
                : activeTool === 'whiteout'
                  ? defaults.whiteoutColor
                  : 'rgba(99, 102, 241, 0.12)'
            }
            fillOpacity={activeTool === 'highlight' ? defaults.highlightOpacity : 0.85}
            stroke="#6366f1"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
        )}
      </svg>

      {/* Live Freehand Canvas */}
      <canvas
        ref={drawCanvasRef}
        className="pointer-events-none absolute inset-0"
        style={{ width: cssWidth, height: cssHeight }}
      />

      {/* Smart Text Edit Hitboxes (only for spans not yet owned by a TextAnnotation) */}
      {activeTool === 'smartText' &&
        filterUnownedTextSpans(textSpans, annotations).map((span) => (
          <button
            key={span.id}
            type="button"
            onMouseEnter={() => setHoveredSpanId(span.id)}
            onMouseLeave={() => setHoveredSpanId(null)}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              handleSmartSpanClick(span);
            }}
            className={`absolute rounded-xs border transition ${
              hoveredSpanId === span.id
                ? 'border-indigo-500 bg-indigo-500/15'
                : 'border-indigo-400/30 bg-indigo-400/5'
            }`}
            style={{
              left: span.x * zoom,
              top: span.y * zoom,
              width: Math.max(8, span.width * zoom),
              height: Math.max(8, span.height * zoom),
            }}
          />
        ))}

      {/* Tight Live Glyph Mask for Direct PDF Text Edits */}
      {annotations.map((ann) => {
        if (ann.type !== 'text' || !ann.originalSpan) return null;
        const vr = ann.originalSpan.visualRect;
        const maskPad = 0.75;
        return (
          <div
            key={`mask-${ann.id}`}
            className="pointer-events-none absolute"
            style={{
              left: (vr.x - maskPad) * zoom,
              top: (vr.y - maskPad) * zoom,
              width: (vr.width + maskPad * 2) * zoom,
              height: (vr.height + maskPad * 2) * zoom,
              backgroundColor: ann.originalSpan.maskColor,
            }}
          />
        );
      })}

      {/* Interactive HTML Layer for Select / Text / Signature */}
      {annotations.map((ann) => {
        const isSelected = selectedAnnotationId === ann.id;

        if (ann.type === 'text') {
          const isEditing = editingTextId === ann.id;
          const isInlineDirect = Boolean(ann.originalSpan);
          const textRot = ann.textRotation ?? 0;
          const isVertical = textRot === 90 || textRot === 270;
          const innerW = (isVertical ? ann.height : ann.width) * zoom;
          const innerH = (isVertical ? ann.width : ann.height) * zoom;
          const innerPad = isInlineDirect
            ? '0px'
            : `${2 * zoom}px ${3 * zoom}px`;
          const innerLineHeight = isInlineDirect ? 1.12 : 1.25;
          const resolvedFamily = cssFontFamily(ann.fontFamily ?? 'sans');
          const canInteractWithText =
            isEditing ||
            activeTool === 'select' ||
            activeTool === 'smartText' ||
            activeTool === 'text';
          return (
            <div
              key={ann.id}
              onPointerDown={(e) => {
                if (activeTool === 'smartText' || activeTool === 'text') {
                  if (!isEditing) {
                    e.stopPropagation();
                  }
                  return;
                }
                startMove(e, ann);
              }}
              onClick={(e) => {
                if (
                  (activeTool === 'smartText' || activeTool === 'text') &&
                  !isEditing
                ) {
                  e.stopPropagation();
                  onSelectAnnotation(ann.id);
                  setEditingTextId(ann.id);
                }
              }}
              onDoubleClick={(e) => {
                if (!canInteractWithText) return;
                e.stopPropagation();
                onSelectAnnotation(ann.id);
                setEditingTextId(ann.id);
              }}
              className={`absolute ${
                canInteractWithText ? 'pointer-events-auto' : 'pointer-events-none'
              } ${
                activeTool === 'smartText' && !isEditing ? 'cursor-text' : ''
              } ${
                isEditing
                  ? 'ring-1 ring-dashed ring-indigo-500/80'
                  : isSelected
                    ? 'ring-2 ring-indigo-500'
                    : canInteractWithText
                      ? 'hover:ring-1 hover:ring-indigo-400/50'
                      : ''
              }`}
              style={{
                left: ann.x * zoom,
                top: ann.y * zoom,
                width: ann.width * zoom,
                height: ann.height * zoom,
                backgroundColor: ann.backgroundColor ?? 'transparent',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: innerW,
                  height: innerH,
                  transform:
                    textRot === 0
                      ? 'translate(-50%, -50%)'
                      : `translate(-50%, -50%) rotate(${textRot}deg)`,
                }}
              >
                {isEditing ? (
                  <textarea
                    autoFocus
                    wrap={isInlineDirect && !ann.text.includes('\n') ? 'off' : 'soft'}
                    value={ann.text}
                    placeholder={t('common.textPlaceholder')}
                    onChange={(e) => {
                      const el = e.currentTarget;
                      const shouldRecord = !textEditRecordedRef.current;
                      if (shouldRecord) textEditRecordedRef.current = true;
                      const patch: Partial<TextAnnotation> = {
                        text: e.target.value,
                      };
                      // Auto-expand box if typed text exceeds current dimensions
                      const neededLocalW = Math.ceil(el.scrollWidth / zoom) + 4;
                      const neededLocalH = Math.ceil(el.scrollHeight / zoom) + 2;
                      if (isVertical) {
                        if (neededLocalW > ann.height) {
                          patch.height = Math.min(visualHeight - ann.y, neededLocalW);
                        }
                        if (neededLocalH > ann.width) {
                          patch.width = Math.min(visualWidth - ann.x, neededLocalH);
                        }
                      } else {
                        if (neededLocalW > ann.width) {
                          patch.width = Math.min(visualWidth - ann.x, neededLocalW);
                        }
                        if (neededLocalH > ann.height) {
                          patch.height = Math.min(visualHeight - ann.y, neededLocalH);
                        }
                      }
                      onUpdateAnnotation(ann.id, patch, shouldRecord);
                    }}
                    onBlur={(e) => {
                      const movedToProperties = Boolean(
                        (e.relatedTarget as HTMLElement | null)?.closest?.(
                          '[data-properties-panel="true"]',
                        ),
                      );
                      setEditingTextId(null);
                      if (
                        !movedToProperties &&
                        freshDirectEditIdRef.current === ann.id &&
                        ann.originalSpan &&
                        ann.text === ann.originalSpan.originalText &&
                        !textEditRecordedRef.current
                      ) {
                        freshDirectEditIdRef.current = null;
                        onDiscardDirectEdit?.(ann.id);
                      } else {
                        freshDirectEditIdRef.current = null;
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        e.currentTarget.blur();
                      }
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    className="h-full w-full resize-none bg-transparent outline-none overflow-hidden"
                    style={{
                      padding: innerPad,
                      fontSize: ann.fontSize * zoom,
                      fontFamily: resolvedFamily,
                      fontStyle: ann.italic ? 'italic' : 'normal',
                      lineHeight: innerLineHeight,
                      whiteSpace:
                        isInlineDirect && !ann.text.includes('\n') ? 'pre' : 'pre-wrap',
                      color: ann.color,
                      textAlign: ann.align,
                      fontWeight: ann.bold ? 700 : 400,
                    }}
                  />
                ) : (
                  <div
                    className="h-full w-full overflow-visible break-words"
                    style={{
                      padding: innerPad,
                      fontSize: ann.fontSize * zoom,
                      fontFamily: resolvedFamily,
                      fontStyle: ann.italic ? 'italic' : 'normal',
                      lineHeight: innerLineHeight,
                      whiteSpace:
                        isInlineDirect && !ann.text.includes('\n') ? 'pre' : 'pre-wrap',
                      color: ann.color,
                      textAlign: ann.align,
                      fontWeight: ann.bold ? 700 : 400,
                    }}
                  >
                    {ann.text ||
                      (isInlineDirect ? null : (
                        <span className="italic opacity-40">
                          {t('common.textPlaceholder')}
                        </span>
                      ))}
                  </div>
                )}
              </div>
              {isSelected &&
                !isEditing &&
                renderResizeHandles(ann.id, {
                  x: ann.x,
                  y: ann.y,
                  width: ann.width,
                  height: ann.height,
                })}
            </div>
          );
        }

        if (ann.type === 'signature') {
          return (
            <div
              key={ann.id}
              onPointerDown={(e) => startMove(e, ann)}
              className={`absolute ${
                activeTool === 'select' ? 'pointer-events-auto' : 'pointer-events-none'
              } ${
                isSelected
                  ? 'ring-2 ring-indigo-500'
                  : activeTool === 'select'
                    ? 'hover:ring-1 hover:ring-indigo-400/60'
                    : ''
              }`}
              style={{
                left: ann.x * zoom,
                top: ann.y * zoom,
                width: ann.width * zoom,
                height: ann.height * zoom,
              }}
            >
              <img
                src={ann.dataUrl}
                alt="Signature"
                draggable={false}
                className="h-full w-full object-contain pointer-events-none"
              />
              {isSelected &&
                renderResizeHandles(ann.id, {
                  x: ann.x,
                  y: ann.y,
                  width: ann.width,
                  height: ann.height,
                })}
            </div>
          );
        }

        if (ann.type === 'highlight' || ann.type === 'rect' || ann.type === 'whiteout') {
          return (
            <div
              key={ann.id}
              onPointerDown={(e) => startMove(e, ann)}
              className={`absolute ${
                activeTool === 'select' ? 'pointer-events-auto' : 'pointer-events-none'
              } ${isSelected ? 'ring-2 ring-indigo-500' : ''}`}
              style={{
                left: ann.x * zoom,
                top: ann.y * zoom,
                width: ann.width * zoom,
                height: ann.height * zoom,
              }}
            >
              {isSelected &&
                renderResizeHandles(ann.id, {
                  x: ann.x,
                  y: ann.y,
                  width: ann.width,
                  height: ann.height,
                })}
            </div>
          );
        }

        if (ann.type === 'line' || ann.type === 'arrow') {
          const minX = Math.min(ann.x1, ann.x2) - 6;
          const minY = Math.min(ann.y1, ann.y2) - 6;
          const w = Math.abs(ann.x2 - ann.x1) + 12;
          const h = Math.abs(ann.y2 - ann.y1) + 12;
          return (
            <React.Fragment key={ann.id}>
              <div
                onPointerDown={(e) => startMove(e, ann)}
                className={`absolute ${
                  activeTool === 'select' ? 'pointer-events-auto' : 'pointer-events-none'
                } ${isSelected ? 'ring-1 ring-indigo-500/70' : ''}`}
                style={{
                  left: minX * zoom,
                  top: minY * zoom,
                  width: w * zoom,
                  height: h * zoom,
                }}
              />
              {isSelected && (
                <>
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      containerRef.current?.setPointerCapture(e.pointerId);
                      interactionRef.current = {
                        mode: 'endpoint',
                        annId: ann.id,
                        end: 'start',
                        recordedHistory: false,
                      };
                    }}
                    className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border border-indigo-600 bg-white"
                    style={{ left: ann.x1 * zoom, top: ann.y1 * zoom }}
                  />
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      containerRef.current?.setPointerCapture(e.pointerId);
                      interactionRef.current = {
                        mode: 'endpoint',
                        annId: ann.id,
                        end: 'end',
                        recordedHistory: false,
                      };
                    }}
                    className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border border-indigo-600 bg-white"
                    style={{ left: ann.x2 * zoom, top: ann.y2 * zoom }}
                  />
                </>
              )}
            </React.Fragment>
          );
        }

        if (ann.type === 'draw' && ann.points.length > 0) {
          const xs = ann.points.map((p) => p.x);
          const ys = ann.points.map((p) => p.y);
          const minX = Math.min(...xs) - 4;
          const minY = Math.min(...ys) - 4;
          const maxX = Math.max(...xs) + 4;
          const maxY = Math.max(...ys) + 4;
          return (
            <div
              key={ann.id}
              onPointerDown={(e) => startMove(e, ann)}
              className={`absolute ${
                activeTool === 'select' ? 'pointer-events-auto' : 'pointer-events-none'
              } ${isSelected ? 'ring-2 ring-indigo-500' : ''}`}
              style={{
                left: minX * zoom,
                top: minY * zoom,
                width: Math.max(12, (maxX - minX) * zoom),
                height: Math.max(12, (maxY - minY) * zoom),
              }}
            />
          );
        }

        return null;
      })}
    </div>
  );
};
