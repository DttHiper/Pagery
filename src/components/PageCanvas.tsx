import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { useI18n } from '../i18n';
import { getVisualPageSize, normalizeRotation } from '../lib/pdfCoordinates';
import {
  computeSafeCanvasSize,
  enforceSmoothCanvasContext,
  extractSmartTextSpans,
  mergeNonOverlappingOcrSpans,
  refineOcrSpansVisualFontsAsync,
  refineOcrSpansWithCanvas,
} from '../lib/pdfViewer';
import { ensureAllCatalogFontsLoaded } from '../lib/fontMatcher';
import { enhanceOcrBoxesWithCanvas } from '../lib/mathOcrEngine';
import { isTauriEnv, ocrPageImage } from '../lib/platform';
import type {
  Annotation,
  PageEntry,
  TextSpanBox,
  ToolDefaults,
  ToolType,
} from '../types/pdf';
import { AnnotationOverlay } from './AnnotationOverlay';

const ZOOM_RERENDER_DEBOUNCE_MS = 120;
const OCR_TARGET_MAX_EDGE_PX = 2800;
const OCR_CACHE_LIMIT = 200;

const ocrSpansCache = new Map<string, TextSpanBox[]>();

// Priority concurrency=1 OCR scheduler so active page scans immediately
// without stalling the main thread across 3-4 visible pages at once.
interface QueuedOcrJob<T> {
  priority: number;
  run: () => Promise<T>;
  resolve: (val: T) => void;
  reject: (err: unknown) => void;
}
const ocrQueue: Array<QueuedOcrJob<unknown>> = [];
let ocrRunning = false;

function drainOcrQueue() {
  if (ocrRunning || ocrQueue.length === 0) return;
  ocrQueue.sort((a, b) => a.priority - b.priority);
  const next = ocrQueue.shift()!;
  ocrRunning = true;
  next
    .run()
    .then(next.resolve, next.reject)
    .finally(() => {
      ocrRunning = false;
      drainOcrQueue();
    });
}

function enqueueOcrTask<T>(priority: number, run: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    ocrQueue.push({
      priority,
      run,
      resolve: resolve as (val: unknown) => void,
      reject,
    });
    drainOcrQueue();
  });
}

function cacheOcrSpans(key: string, spans: TextSpanBox[]) {
  if (ocrSpansCache.size >= OCR_CACHE_LIMIT && !ocrSpansCache.has(key)) {
    const firstKey = ocrSpansCache.keys().next().value;
    if (firstKey !== undefined) ocrSpansCache.delete(firstKey);
  }
  ocrSpansCache.set(key, spans);
}

export interface PageTextStatus {
  pageId: string;
  nativeCount: number;
  totalCount: number;
  isScanning: boolean;
  ocrAttempted: boolean;
}

interface PageCanvasProps {
  page: PageEntry;
  proxy: PDFDocumentProxy | undefined;
  zoom: number;
  activeTool: ToolType;
  defaults: ToolDefaults;
  annotations: Annotation[];
  selectedAnnotationId: string | null;
  activeSignature: { id?: string; dataUrl: string } | null;
  isActivePage: boolean;
  ocrTrigger: { pageId: string; nonce: number } | null;
  onPageTextStatus?: (status: PageTextStatus) => void;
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
  isActivePage,
  ocrTrigger,
  onPageTextStatus,
  registerPageRef,
  onSelectAnnotation,
  onAddAnnotation,
  onUpdateAnnotation,
  onDiscardDirectEdit,
  onRequestSignatureModal,
}) => {
  const { t } = useI18n();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderedIdentityRef = useRef<string | null>(null);
  const nativeSpansRef = useRef<TextSpanBox[]>([]);
  const ocrInFlightRef = useRef<Promise<TextSpanBox[]> | null>(null);
  const lastHandledOcrNonceRef = useRef<number | null>(null);

  const [textSpans, setTextSpans] = useState<TextSpanBox[]>([]);
  const [nativeLoaded, setNativeLoaded] = useState(false);
  const [nativeCount, setNativeCount] = useState(0);
  const [isScanningOcr, setIsScanningOcr] = useState(false);
  const [ocrAttempted, setOcrAttempted] = useState(false);
  const [isNearViewport, setIsNearViewport] = useState(false);

  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const effRot = normalizeRotation(page.originalRotation + page.extraRotation);
  const visual = getVisualPageSize(page.cropBox, effRot);
  const cssWidth = visual.width * zoom;
  const cssHeight = visual.height * zoom;
  const pageIdentity = `${page.sourceId}:${page.sourcePageIndex}:${effRot}`;

  // Pre-warm all 60 bundled local fonts in browser cache so visual font matching on click is instant
  useEffect(() => {
    if (proxy) {
      void ensureAllCatalogFontsLoaded();
    }
  }, [proxy]);

  // Track proximity to viewport so auto-OCR only runs for visible / nearby pages
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsNearViewport(true);
          }
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Extract native PDF text spans when source page or rotation changes (independent of zoom)
  useEffect(() => {
    let cancelled = false;
    nativeSpansRef.current = [];
    ocrInFlightRef.current = null;
    setTextSpans([]);
    setNativeLoaded(false);
    setNativeCount(0);
    setOcrAttempted(false);
    setIsScanningOcr(false);

    async function loadSpans() {
      if (!proxy) return;
      try {
        const pdfPage = await proxy.getPage(page.sourcePageIndex + 1);
        if (cancelled) return;
        const spans = await extractSmartTextSpans(pdfPage, effRot);
        if (cancelled) return;
        nativeSpansRef.current = spans;
        setNativeCount(spans.length);
        setNativeLoaded(true);

        const cachedOcr = ocrSpansCache.get(pageIdentity);
        if (cachedOcr) {
          setTextSpans(mergeNonOverlappingOcrSpans(spans, cachedOcr));
          setOcrAttempted(true);
        } else {
          setTextSpans(spans);
        }
      } catch {
        if (!cancelled) {
          setNativeLoaded(true);
        }
      }
    }
    loadSpans();
    return () => {
      cancelled = true;
    };
  }, [proxy, page.sourcePageIndex, effRot, pageIdentity]);

  const runLocalOcr = useCallback(
    async (options?: { force?: boolean; priority?: number }): Promise<TextSpanBox[]> => {
      if (!proxy || !isTauriEnv()) return nativeSpansRef.current;

      if (options?.force) {
        ocrSpansCache.delete(pageIdentity);
      } else {
        const cached = ocrSpansCache.get(pageIdentity);
        if (cached) {
          const merged = mergeNonOverlappingOcrSpans(nativeSpansRef.current, cached);
          setTextSpans(merged);
          setOcrAttempted(true);
          return merged;
        }
      }

      if (ocrInFlightRef.current) {
        return ocrInFlightRef.current;
      }

      const priority = options?.priority ?? (isActivePage ? 0 : 1);
      const task = enqueueOcrTask(priority, async () => {
        setIsScanningOcr(true);
        try {
          let sourceCanvas: HTMLCanvasElement | null = null;
          const visibleCanvas = canvasRef.current;
          if (
            visibleCanvas &&
            renderedIdentityRef.current === pageIdentity &&
            Math.max(visibleCanvas.width, visibleCanvas.height) >= 2200
          ) {
            sourceCanvas = visibleCanvas;
          } else {
            const pdfPage = await proxy.getPage(page.sourcePageIndex + 1);
            const longestEdge = Math.max(visual.width, visual.height, 1);
            const ocrScale = Math.min(2.2, OCR_TARGET_MAX_EDGE_PX / longestEdge);
            const viewport = pdfPage.getViewport({ scale: ocrScale, rotation: effRot });
            const offscreen = document.createElement('canvas');
            offscreen.width = Math.max(1, Math.floor(viewport.width));
            offscreen.height = Math.max(1, Math.floor(viewport.height));
            const offCtx = offscreen.getContext('2d');
            if (!offCtx) return nativeSpansRef.current;

            enforceSmoothCanvasContext(offCtx);
            offCtx.fillStyle = '#ffffff';
            offCtx.fillRect(0, 0, offscreen.width, offscreen.height);
            await pdfPage.render({ canvasContext: offCtx, viewport }).promise;
            sourceCanvas = offscreen;
          }

          // Hardware-fast high-quality JPEG (~12ms vs ~300ms PNG zlib) with PNG fallback
          let imgBlob = await new Promise<Blob | null>((resolve) =>
            sourceCanvas!.toBlob((b) => resolve(b), 'image/jpeg', 0.94),
          );
          if (!imgBlob) {
            imgBlob = await new Promise<Blob | null>((resolve) =>
              sourceCanvas!.toBlob((b) => resolve(b), 'image/png'),
            );
          }
          if (!imgBlob) return nativeSpansRef.current;

          const imgBytes = new Uint8Array(await imgBlob.arrayBuffer());
          const osBoxes = await ocrPageImage(imgBytes);
          const enhancedBoxes = await enhanceOcrBoxesWithCanvas(
            sourceCanvas,
            osBoxes,
            ocrPageImage,
          );
          const baseOcrSpans = refineOcrSpansWithCanvas(
            enhancedBoxes,
            sourceCanvas,
            visual.width,
            visual.height,
            page.cropBox,
            effRot,
          );
          const ocrSpans = await refineOcrSpansVisualFontsAsync(
            baseOcrSpans,
            sourceCanvas,
            visual.width,
            visual.height,
          );
          cacheOcrSpans(pageIdentity, ocrSpans);
          const merged = mergeNonOverlappingOcrSpans(nativeSpansRef.current, ocrSpans);
          setTextSpans(merged);
          setOcrAttempted(true);
          return merged;
        } catch {
          setOcrAttempted(true);
          return nativeSpansRef.current;
        } finally {
          setIsScanningOcr(false);
          ocrInFlightRef.current = null;
        }
      });

      ocrInFlightRef.current = task;
      return task;
    },
    [
      proxy,
      page.sourcePageIndex,
      page.cropBox,
      effRot,
      pageIdentity,
      visual.width,
      visual.height,
      isActivePage,
    ],
  );

  // Pre-warm local OCR silently in the background for image-only / rasterized
  // pages as soon as they enter the viewport (active page first), so spans are
  // already cached and instant when the user clicks Edit PDF text or double-clicks.
  useEffect(() => {
    if (
      nativeLoaded &&
      nativeCount === 0 &&
      !ocrAttempted &&
      !isScanningOcr &&
      (isActivePage || isNearViewport) &&
      isTauriEnv()
    ) {
      void runLocalOcr({ priority: isActivePage ? 0 : 1 });
    }
  }, [
    nativeLoaded,
    nativeCount,
    ocrAttempted,
    isScanningOcr,
    isActivePage,
    isNearViewport,
    runLocalOcr,
  ]);

  // Manual OCR trigger from PropertiesPanel ("Scan page text (OCR)")
  useEffect(() => {
    if (!ocrTrigger || ocrTrigger.pageId !== page.id) return;
    if (lastHandledOcrNonceRef.current === ocrTrigger.nonce) return;
    lastHandledOcrNonceRef.current = ocrTrigger.nonce;
    void runLocalOcr({ force: true, priority: 0 });
  }, [ocrTrigger, page.id, runLocalOcr]);

  // Report active page's text-detection state to PropertiesPanel
  useEffect(() => {
    if (!isActivePage || !onPageTextStatus) return;
    onPageTextStatus({
      pageId: page.id,
      nativeCount,
      totalCount: textSpans.length,
      isScanning: isScanningOcr,
      ocrAttempted,
    });
  }, [
    isActivePage,
    onPageTextStatus,
    page.id,
    nativeCount,
    textSpans.length,
    isScanningOcr,
    ocrAttempted,
  ]);

  // Double-buffered offscreen render: instant CSS scaling during pinch/zoom + debounced crisp HiDPI swap
  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    const isInitialOrPageChange = renderedIdentityRef.current !== pageIdentity;

    async function renderPage() {
      if (!proxy || !canvasRef.current) return;
      try {
        const pdfPage = await proxy.getPage(page.sourcePageIndex + 1);
        if (cancelled || !canvasRef.current) return;

        const safe = computeSafeCanvasSize(cssWidth, cssHeight, dpr);
        const renderScale = (safe.width / Math.max(1, visual.width));
        const viewport = pdfPage.getViewport({ scale: renderScale, rotation: effRot });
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
        renderedIdentityRef.current = pageIdentity;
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
  }, [proxy, pageIdentity, page.sourcePageIndex, effRot, cssWidth, cssHeight, visual.width, dpr]);

  return (
    <div
      ref={(el) => {
        wrapperRef.current = el;
        registerPageRef(page.id, el);
      }}
      data-page-id={page.id}
      className="relative mx-auto my-4 shrink-0 overflow-hidden rounded-[2px] bg-white ring-1 ring-black/8 dark:ring-white/8"
      style={{
        width: cssWidth,
        height: cssHeight,
        boxShadow: 'var(--pg-shadow-sheet)',
      }}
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
        onRequestOcr={isTauriEnv() ? runLocalOcr : undefined}
        onSelectAnnotation={onSelectAnnotation}
        onAddAnnotation={onAddAnnotation}
        onUpdateAnnotation={onUpdateAnnotation}
        onDiscardDirectEdit={onDiscardDirectEdit}
        onRequestSignatureModal={onRequestSignatureModal}
      />
      {isScanningOcr && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute top-3 right-3 z-20 inline-flex items-center gap-2 rounded-lg border border-[var(--pg-border-strong)] bg-[var(--pg-surface)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--pg-text-primary)] shadow-[var(--pg-shadow-float)]"
        >
          <Loader2
            className="h-3.5 w-3.5 animate-spin text-[var(--pg-accent)]"
            strokeWidth={1.75}
          />
          <span>{t('status.scanningOcr')}</span>
        </div>
      )}
    </div>
  );
};
