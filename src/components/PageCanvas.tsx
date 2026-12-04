import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getVisualPageSize, normalizeRotation } from '../lib/pdfCoordinates';
import {
  enforceSmoothCanvasContext,
  extractSmartTextSpans,
} from '../lib/pdfViewer';
import type {
  Annotation,
  PageEntry,
  TextSpanBox,
  ToolDefaults,
  ToolType,
} from '../types/pdf';
import { AnnotationOverlay } from './AnnotationOverlay';

const ZOOM_RERENDER_DEBOUNCE_MS = 120;

interface PageCanvasProps {
  page: PageEntry;
  proxy: PDFDocumentProxy | undefined;
  zoom: number;
  activeTool: ToolType;
  defaults: ToolDefaults;
  annotations: Annotation[];
  selectedAnnotationId: string | null;
  activeSignature: { id?: string; dataUrl: string } | null;
  registerPageRef: (pageId: string, el: HTMLDivElement | null) => void;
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

export const PageCanvas: React.FC<PageCanvasProps> = ({
  page,
  proxy,
  zoom,
  activeTool,
  defaults,
  annotations,
  selectedAnnotationId,
  activeSignature,
  registerPageRef,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDiscardDirectEdit,
  onRequestSignatureModal,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderedIdentityRef = useRef<string | null>(null);
  const [textSpans, setTextSpans] = useState<TextSpanBox[]>([]);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  const effRot = normalizeRotation(page.originalRotation + page.extraRotation);
  const visual = getVisualPageSize(page.cropBox, effRot);
  const cssWidth = visual.width * zoom;
  const cssHeight = visual.height * zoom;

  // Extract smart text spans only when source page or rotation changes (independent of zoom)
  useEffect(() => {
    let cancelled = false;
    async function loadSpans() {
      if (!proxy) return;
      try {
        const pdfPage = await proxy.getPage(page.sourcePageIndex + 1);
        if (cancelled) return;
        const spans = await extractSmartTextSpans(pdfPage, effRot);
        if (!cancelled) setTextSpans(spans);
      } catch {
        // ignore extraction errors during rapid document switches
      }
    }
    loadSpans();
    return () => {
      cancelled = true;
    };
  }, [proxy, page.sourcePageIndex, effRot]);

  // Double-buffered offscreen render: instant CSS scaling during pinch/zoom + debounced crisp HiDPI swap
  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    const identity = `${page.sourceId}:${page.sourcePageIndex}:${effRot}`;
    const isInitialOrPageChange = renderedIdentityRef.current !== identity;

    async function renderPage() {
      if (!proxy || !canvasRef.current) return;
      try {
        const pdfPage = await proxy.getPage(page.sourcePageIndex + 1);
        if (cancelled || !canvasRef.current) return;

        const viewport = pdfPage.getViewport({ scale: zoom * dpr, rotation: effRot });
        const targetW = Math.max(1, Math.floor(viewport.width));
        const targetH = Math.max(1, Math.floor(viewport.height));

        const offscreen = document.createElement('canvas');
        offscreen.width = targetW;
        offscreen.height = targetH;
        const offCtx = offscreen.getContext('2d');
        if (!offCtx) return;
        enforceSmoothCanvasContext(offCtx);

        renderTask = pdfPage.render({ canvasContext: offCtx, viewport });
        await renderTask.promise;

        if (cancelled || !canvasRef.current) return;
        const visibleCanvas = canvasRef.current;
        visibleCanvas.width = targetW;
        visibleCanvas.height = targetH;
        const visibleCtx = visibleCanvas.getContext('2d');
        if (visibleCtx) {
          enforceSmoothCanvasContext(visibleCtx);
          visibleCtx.drawImage(offscreen, 0, 0);
        }
        renderedIdentityRef.current = identity;
      } catch {
        // ignore cancelled render tasks during rapid zoom
      }
    }

    if (isInitialOrPageChange) {
      renderPage();
      return () => {
        cancelled = true;
        renderTask?.cancel();
      };
    }

    const timer = window.setTimeout(() => {
      renderPage();
    }, ZOOM_RERENDER_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      renderTask?.cancel();
    };
  }, [proxy, page.sourceId, page.sourcePageIndex, effRot, zoom, dpr]);

  return (
    <div
      ref={(el) => registerPageRef(page.id, el)}
      data-page-id={page.id}
      className="relative mx-auto my-5 shrink-0 overflow-hidden rounded-sm bg-white shadow-xl ring-1 ring-black/10 dark:ring-white/10"
      style={{ width: cssWidth, height: cssHeight }}
    >
      <canvas
        ref={canvasRef}
        className="block"
        style={{ width: cssWidth, height: cssHeight }}
      />
      <AnnotationOverlay
        pageId={page.id}
        visualWidth={visual.width}
        visualHeight={visual.height}
        zoom={zoom}
        dpr={dpr}
        activeTool={activeTool}
        defaults={defaults}
        annotations={annotations}
        selectedAnnotationId={selectedAnnotationId}
        activeSignature={activeSignature}
        textSpans={textSpans}
        pdfCanvasRef={canvasRef}
        onSelectAnnotation={onSelectAnnotation}
        onAddAnnotation={onAddAnnotation}
        onUpdateAnnotation={onUpdateAnnotation}
        onDiscardDirectEdit={onDiscardDirectEdit}
        onRequestSignatureModal={onRequestSignatureModal}
      />
    </div>
  );
};
