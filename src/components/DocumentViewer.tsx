import React, { useEffect, useLayoutEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getVisualPageSize, normalizeRotation } from '../lib/pdfCoordinates';
import {
  clampZoom,
  computeAnchoredScroll,
  computeWheelZoomFactor,
} from '../lib/zoomUtils';
import type {
  Annotation,
  PageEntry,
  ToolDefaults,
  ToolType,
  ZoomMode,
} from '../types/pdf';
import { PageCanvas, type PageTextStatus } from './PageCanvas';

interface SafariGestureEvent extends Event {
  scale: number;
  clientX: number;
  clientY: number;
}

interface PendingAnchor {
  prevZoom: number;
  nextZoom: number;
  pointerOffsetX: number;
  pointerOffsetY: number;
}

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
  ocrTrigger: { pageId: string; nonce: number } | null;
  onActivePageTextStatus?: (status: PageTextStatus) => void;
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
  ocrTrigger,
  onActivePageTextStatus,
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
  const zoomRef = useRef(zoom);
  const zoomModeRef = useRef(zoomMode);
  const onChangeZoomRef = useRef(onChangeZoom);
  const pendingAnchorRef = useRef<PendingAnchor | null>(null);

  zoomRef.current = zoom;
  zoomModeRef.current = zoomMode;
  onChangeZoomRef.current = onChangeZoom;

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
      if (zoomModeRef.current === 'custom') return;
      const target = pages.find((p) => p.id === activePageId) ?? pages[0];
      const effRot = normalizeRotation(target.originalRotation + target.extraRotation);
      const visual = getVisualPageSize(target.cropBox, effRot);
      const availW = Math.max(200, container.clientWidth - 64);
      const availH = Math.max(200, container.clientHeight - 48);
      const next =
        zoomModeRef.current === 'fitWidth'
          ? availW / visual.width
          : Math.min(availW / visual.width, availH / visual.height);
      const clamped = clampZoom(next);
      zoomRef.current = clamped;
      onChangeZoomRef.current(clamped);
    };

    computeFit();
    const ro = new ResizeObserver(computeFit);
    ro.observe(container);
    return () => ro.disconnect();
  }, [zoomMode, pages, activePageId]);

  // Synchronously adjust scroll position right after zoom commits so the cursor focal point stays locked
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    const container = containerRef.current;
    if (!anchor || !container) return;
    pendingAnchorRef.current = null;

    const nextScroll = computeAnchoredScroll({
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
      pointerOffsetX: anchor.pointerOffsetX,
      pointerOffsetY: anchor.pointerOffsetY,
      prevZoom: anchor.prevZoom,
      nextZoom: zoom,
    });
    container.scrollLeft = nextScroll.scrollLeft;
    container.scrollTop = nextScroll.scrollTop;
  }, [zoom]);

  // Native non-passive wheel & Safari/WKWebView trackpad pinch zoom with rAF batching
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let rafId: number | null = null;
    let pendingFactor = 1;
    let pointerClientX = 0;
    let pointerClientY = 0;
    let gestureChangeDriven = false;
    let lastGestureChangeAt = 0;
    let lastGestureScale = 1;

    const flushZoom = () => {
      rafId = null;
      const factor = pendingFactor;
      pendingFactor = 1;
      if (Math.abs(factor - 1) < 1e-4) return;

      const prevZoom = zoomRef.current;
      const nextZoom = clampZoom(prevZoom * factor);
      if (nextZoom === prevZoom) return;

      const rect = container.getBoundingClientRect();
      pendingAnchorRef.current = {
        prevZoom,
        nextZoom,
        pointerOffsetX: pointerClientX - rect.left,
        pointerOffsetY: pointerClientY - rect.top,
      };
      zoomRef.current = nextZoom;
      zoomModeRef.current = 'custom';
      onChangeZoomRef.current(nextZoom, 'custom');
    };

    const scheduleZoom = (factor: number, clientX: number, clientY: number) => {
      pendingFactor *= factor;
      pointerClientX = clientX;
      pointerClientY = clientY;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushZoom);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      // Only defer to gesturechange if gesturechange has actually produced scale deltas
      if (gestureChangeDriven && performance.now() - lastGestureChangeAt < 300) {
        return;
      }
      gestureChangeDriven = false;
      const factor = computeWheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey);
      scheduleZoom(factor, e.clientX, e.clientY);
    };

    const onGestureStart = (e: Event) => {
      e.preventDefault();
      const ge = e as SafariGestureEvent;
      gestureChangeDriven = false;
      lastGestureScale = Number.isFinite(ge.scale) && ge.scale > 0 ? ge.scale : 1;
    };

    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as SafariGestureEvent;
      if (!Number.isFinite(ge.scale) || ge.scale <= 0) return;
      const rawFactor = ge.scale / lastGestureScale;
      if (Math.abs(rawFactor - 1) < 1e-4) return;
      gestureChangeDriven = true;
      lastGestureChangeAt = performance.now();
      lastGestureScale = ge.scale;
      // Clamp per-event factor to guard against spurious spikes
      const factor = Math.max(0.85, Math.min(1.18, rawFactor));
      const rect = container.getBoundingClientRect();
      const cx = Number.isFinite(ge.clientX) ? ge.clientX : rect.left + rect.width / 2;
      const cy = Number.isFinite(ge.clientY) ? ge.clientY : rect.top + rect.height / 2;
      scheduleZoom(factor, cx, cy);
    };

    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      gestureChangeDriven = false;
      lastGestureScale = 1;
    };

    const onWindowBlur = () => {
      gestureChangeDriven = false;
      lastGestureScale = 1;
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('gesturestart', onGestureStart, { passive: false });
    container.addEventListener('gesturechange', onGestureChange, { passive: false });
    container.addEventListener('gestureend', onGestureEnd, { passive: false });
    window.addEventListener('blur', onWindowBlur);

    return () => {
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('gesturestart', onGestureStart);
      container.removeEventListener('gesturechange', onGestureChange);
      container.removeEventListener('gestureend', onGestureEnd);
      window.removeEventListener('blur', onWindowBlur);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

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

  return (
    <main
      ref={containerRef}
      className="flex-1 overflow-auto bg-[var(--pg-canvas)] px-8 py-6"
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
            isActivePage={page.id === (activePageId ?? pages[0]?.id)}
            ocrTrigger={ocrTrigger}
            onPageTextStatus={onActivePageTextStatus}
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
