import React, { useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getVisualPageSize, normalizeRotation } from '../lib/pdfCoordinates';
import type {
  Annotation,
  PageEntry,
  ToolDefaults,
  ToolType,
  ZoomMode,
} from '../types/pdf';
import { PageCanvas } from './PageCanvas';

interface DocumentViewerProps {
  pages: PageEntry[];
  proxies: Record<string, PDFDocumentProxy>;
  annotationsByPage: Record<string, Annotation[]>;
  activePageId: string | null;
  selectedAnnotationId: string | null;
  zoom: number;
  zoomMode: ZoomMode;
  activeTool: ToolType;
  defaults: ToolDefaults;
  activeSignature: { id?: string; dataUrl: string } | null;
  scrollToPageTrigger: { pageId: string; nonce: number } | null;
  onChangeZoom: (nextZoom: number, mode?: ZoomMode) => void;
  onActivePageVisible: (pageId: string) => void;
  onSelectAnnotation: (id: string | null) => void;
  onAddAnnotation: (pageId: string, ann: Annotation) => void;
  onUpdateAnnotation: (
    pageId: string,
    annId: string,
    patch: Partial<Annotation>,
    recordHistory?: boolean,
  ) => void;
  onDiscardDirectEdit?: (pageId: string, annId: string) => void;
  onRequestSignatureModal: () => void;
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  pages,
  proxies,
  annotationsByPage,
  activePageId,
  selectedAnnotationId,
  zoom,
  zoomMode,
  activeTool,
  defaults,
  activeSignature,
  scrollToPageTrigger,
  onChangeZoom,
  onActivePageVisible,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDiscardDirectEdit,
  onRequestSignatureModal,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pageRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const registerPageRef = (pageId: string, el: HTMLDivElement | null) => {
    if (el) {
      pageRefs.current.set(pageId, el);
    } else {
      pageRefs.current.delete(pageId);
    }
  };

  // Recompute Fit Width / Fit Page zoom when container resizes or mode changes
  useEffect(() => {
    if (zoomMode === 'custom' || pages.length === 0) return;
    const container = containerRef.current;
    if (!container) return;

    const computeFit = () => {
      const target = pages.find((p) => p.id === activePageId) ?? pages[0];
      const effRot = normalizeRotation(target.originalRotation + target.extraRotation);
      const visual = getVisualPageSize(target.cropBox, effRot);
      const availW = Math.max(200, container.clientWidth - 64);
      const availH = Math.max(200, container.clientHeight - 48);
      const next =
        zoomMode === 'fitWidth'
          ? availW / visual.width
          : Math.min(availW / visual.width, availH / visual.height);
      onChangeZoom(Math.max(0.25, Math.min(3.5, next)), zoomMode);
    };

    computeFit();
    const ro = new ResizeObserver(computeFit);
    ro.observe(container);
    return () => ro.disconnect();
  }, [zoomMode, pages, activePageId, onChangeZoom]);

  // Scroll to page when clicked from sidebar
  useEffect(() => {
    if (!scrollToPageTrigger) return;
    const el = pageRefs.current.get(scrollToPageTrigger.pageId);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [scrollToPageTrigger]);

  // Track active page while scrolling
  useEffect(() => {
    const container = containerRef.current;
    if (!container || pages.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestId: string | null = null;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestId = (entry.target as HTMLElement).dataset.pageId ?? null;
          }
        }
        if (bestId) onActivePageVisible(bestId);
      },
      { root: container, threshold: [0.25, 0.5, 0.75] },
    );

    for (const page of pages) {
      const el = pageRefs.current.get(page.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [pages, onActivePageVisible]);

  // Ctrl/Cmd + Wheel zoom
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    onChangeZoom(Math.max(0.25, Math.min(4, zoom * factor)), 'custom');
  };

  return (
    <main
      ref={containerRef}
      onWheel={handleWheel}
      className="flex-1 overflow-auto bg-zinc-200/80 px-6 py-4 dark:bg-zinc-950"
    >
      <div className="flex min-h-full flex-col items-center">
        {pages.map((page) => (
          <PageCanvas
            key={page.id}
            page={page}
            proxy={proxies[page.sourceId]}
            zoom={zoom}
            activeTool={activeTool}
            defaults={defaults}
            annotations={annotationsByPage[page.id] ?? []}
            selectedAnnotationId={selectedAnnotationId}
            activeSignature={activeSignature}
            registerPageRef={registerPageRef}
            onSelectAnnotation={onSelectAnnotation}
            onAddAnnotation={(ann) => onAddAnnotation(page.id, ann)}
            onUpdateAnnotation={(annId, patch, rec) =>
              onUpdateAnnotation(page.id, annId, patch, rec)
            }
            onDiscardDirectEdit={(annId) =>
              onDiscardDirectEdit?.(page.id, annId)
            }
            onRequestSignatureModal={onRequestSignatureModal}
          />
        ))}
      </div>
    </main>
  );
};
