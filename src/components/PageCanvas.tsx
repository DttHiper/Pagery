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
  const [textSpans, setTextSpans] = useState<TextSpanBox[]>([]);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);

  const effRot = normalizeRotation(page.originalRotation + page.extraRotation);
  const visual = getVisualPageSize(page.cropBox, effRot);
  const cssWidth = visual.width * zoom;
  const cssHeight = visual.height * zoom;

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderPage() {
      if (!proxy || !canvasRef.current) return;
      try {
        const pdfPage = await proxy.getPage(page.sourcePageIndex + 1);
        if (cancelled || !canvasRef.current) return;

        const viewport = pdfPage.getViewport({ scale: zoom * dpr, rotation: effRot });
        const canvas = canvasRef.current;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        enforceSmoothCanvasContext(ctx);

        renderTask = pdfPage.render({ canvasContext: ctx, viewport });
        await renderTask.promise;

        if (!cancelled) {
          const spans = await extractSmartTextSpans(pdfPage, effRot);
          if (!cancelled) setTextSpans(spans);
        }
      } catch {
        // ignore cancelled render tasks during rapid zoom
      }
    }

    renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [proxy, page.sourcePageIndex, effRot, zoom, dpr]);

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
