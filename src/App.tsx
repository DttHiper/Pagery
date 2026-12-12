import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { listen } from '@tauri-apps/api/event';
import { I18nProvider, useI18n } from './i18n';
import { CompressModal } from './components/CompressModal';
import { DocumentViewer } from './components/DocumentViewer';
import type { PageTextStatus } from './components/PageCanvas';
import { PropertiesPanel } from './components/PropertiesPanel';
import { SignatureModal } from './components/SignatureModal';
import { StatusBar } from './components/StatusBar';
import { ThumbnailSidebar } from './components/ThumbnailSidebar';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import { ToolRail } from './components/ToolRail';
import { TopToolbar } from './components/TopToolbar';
import { UpdateModal, type UpdateProgress } from './components/UpdateModal';
import { WelcomeScreen } from './components/WelcomeScreen';
import { getVisualPageSize, normalizeRotation } from './lib/pdfCoordinates';
import { computeStepZoom } from './lib/zoomUtils';
import {
  PdfLoadError,
  computeSafeCanvasSize,
  enforceSmoothCanvasContext,
  extractPagesMetadata,
  loadPdfProxy,
  measureCssFontVerticalMetrics,
  measureCssTextWidth,
} from './lib/pdfViewer';
import { getCssFontFamily } from './lib/fontCatalog';
import {
  type UpdateInfo,
  checkForUpdates,
  downloadAndInstallUpdate,
  getSkippedUpdateVersion,
  isTauriEnv,
  loadSavedSignatures,
  openPdfDialog,
  openReleaseUrl,
  persistSignature,
  readPdfFromPath,
  removeSavedSignature,
  savePdfDialog,
  setSkippedUpdateVersion,
} from './lib/platform';
import { documentReducer, initialDocumentState } from './store/documentReducer';
import type {
  Annotation,
  PageEntry,
  SavedSignature,
  ShapeVariant,
  ThemeMode,
  ToolDefaults,
  ToolType,
  ZoomMode,
} from './types/pdf';

const DEFAULT_TOOL_SETTINGS: ToolDefaults = {
  fontSize: 14,
  fontFamily: 'noto-sans',
  textColor: '#111827',
  textAlign: 'left',
  textBold: false,
  textItalic: false,
  highlightColor: '#fde047',
  highlightOpacity: 0.35,
  strokeColor: '#ef4444',
  fillColor: 'transparent',
  strokeWidth: 2,
  shapeOpacity: 1,
  drawColor: '#2563eb',
  drawWidth: 2.5,
  whiteoutColor: '#ffffff',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const PageryWorkspace: React.FC = () => {
  const { t } = useI18n();
  const [docState, dispatch] = useReducer(documentReducer, initialDocumentState);
  const [proxies, setProxies] = useState<Record<string, PDFDocumentProxy>>({});
  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [shapeVariant, setShapeVariant] = useState<ShapeVariant>('rect');
  const [toolDefaults, setToolDefaults] = useState<ToolDefaults>(DEFAULT_TOOL_SETTINGS);
  const [zoom, setZoom] = useState(1);
  const [zoomMode, setZoomMode] = useState<ZoomMode>('fitWidth');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [scrollTrigger, setScrollTrigger] = useState<{
    pageId: string;
    nonce: number;
  } | null>(null);

  const [savedSignatures, setSavedSignatures] = useState<SavedSignature[]>([]);
  const [activeSignature, setActiveSignature] = useState<{
    id?: string;
    dataUrl: string;
  } | null>(null);
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);

  const [compressModalOpen, setCompressModalOpen] = useState(false);
  const [compressProgress, setCompressProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);
  const [updateInstallProgress, setUpdateInstallProgress] =
    useState<UpdateProgress | null>(null);
  const [updateInstallError, setUpdateInstallError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [activePageTextStatus, setActivePageTextStatus] =
    useState<PageTextStatus | null>(null);
  const [ocrTrigger, setOcrTrigger] = useState<{
    pageId: string;
    nonce: number;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);

  const showToast = useCallback((kind: 'error' | 'success', text: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: makeId('toast'), kind, text });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  // Theme class sync
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Preload core document & math fonts so inline text metrics and OCR math templates are ready immediately
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    const specs = [
      '400 12px "Noto Sans"',
      '700 12px "Noto Sans"',
      'italic 400 12px "Noto Sans"',
      '400 12px "Noto Serif"',
      '700 12px "Noto Serif"',
      'italic 400 12px "Noto Serif"',
      '400 12px "Noto Sans Mono"',
      '700 12px "Noto Sans Mono"',
      '400 16px "Noto Sans Math"',
      '400 16px "STIX Two Math"',
      '400 12px "Inter"',
      '400 14px "JetBrains Mono"',
    ];
    Promise.all(specs.map((s) => document.fonts.load(s))).catch(() => {});
  }, []);

  // Load persisted signatures on mount
  useEffect(() => {
    loadSavedSignatures()
      .then((list) => {
        setSavedSignatures(list);
        if (list.length > 0) {
          setActiveSignature({ id: list[0].id, dataUrl: list[0].dataUrl });
        }
      })
      .catch(() => {
        // ignore startup read failure
      });
  }, []);

  const runUpdateCheck = useCallback(
    async (manual: boolean) => {
      try {
        const info = await checkForUpdates();
        if (!info) return;
        if (info.hasUpdate) {
          const skipped = getSkippedUpdateVersion();
          if (!manual && skipped === info.latestVersion) return;
          setAvailableUpdate(info);
        } else if (manual) {
          setAvailableUpdate(info);
        }
      } catch (err: unknown) {
        if (manual) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast('error', t('errors.updateCheckFailed', { reason: msg }));
        }
      }
    },
    [showToast, t],
  );

  // Automatic silent update check on startup + native menu "Check for Updates..." listener
  useEffect(() => {
    if (!isTauriEnv()) return;
    runUpdateCheck(false);
    let unlistenMenu: (() => void) | undefined;
    let unlistenProgress: (() => void) | undefined;
    listen('menu-check-updates', () => {
      setUpdateInstallProgress(null);
      setUpdateInstallError(null);
      runUpdateCheck(true);
    })
      .then((fn) => {
        unlistenMenu = fn;
      })
      .catch(() => {
        // ignore if event listener unavailable
      });
    listen<UpdateProgress>('update-progress', (event) => {
      if (event.payload && typeof event.payload === 'object') {
        setUpdateInstallProgress(event.payload);
      }
    })
      .then((fn) => {
        unlistenProgress = fn;
      })
      .catch(() => {
        // ignore
      });
    return () => {
      unlistenMenu?.();
      unlistenProgress?.();
    };
  }, [runUpdateCheck]);

  const loadBytesIntoDocument = useCallback(
    async (
      name: string,
      path: string | null,
      bytes: Uint8Array,
      mode: 'open' | 'merge',
    ) => {
      try {
        const proxy = await loadPdfProxy(bytes);
        const metas = await extractPagesMetadata(proxy);
        const sourceId = makeId('src');
        const entries: PageEntry[] = metas.map((m) => ({
          id: makeId('pg'),
          sourceId,
          sourcePageIndex: m.pageIndex,
          originalRotation: m.originalRotation,
          extraRotation: 0,
          cropBox: m.cropBox,
        }));

        if (mode === 'open') {
          setProxies((prev) => {
            Object.values(prev).forEach((p) => p.destroy().catch(() => {}));
            return { [sourceId]: proxy };
          });
          dispatch({
            type: 'OPEN_DOCUMENT',
            source: { id: sourceId, name, bytes },
            pages: entries,
            filePath: path,
            fileName: name,
          });
          setZoomMode('fitWidth');
        } else {
          setProxies((prev) => ({ ...prev, [sourceId]: proxy }));
          dispatch({
            type: 'MERGE_DOCUMENT',
            source: { id: sourceId, name, bytes },
            pages: entries,
            insertAfterPageId: docState.activePageId,
          });
          showToast(
            'success',
            t('notifications.merged', { count: entries.length, name }),
          );
        }
      } catch (err: unknown) {
        if (err instanceof PdfLoadError) {
          showToast(
            'error',
            err.code === 'PASSWORD_REQUIRED'
              ? t('errors.passwordProtected')
              : t('errors.corruptedPdf'),
          );
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          showToast('error', t('errors.openFailed', { reason: msg }));
        }
      }
    },
    [docState.activePageId, showToast, t],
  );

  const handleOpenPdf = useCallback(async () => {
    try {
      const res = await openPdfDialog();
      if (!res) return;
      await loadBytesIntoDocument(res.name, res.path, res.bytes, 'open');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('error', t('errors.openFailed', { reason: msg }));
    }
  }, [loadBytesIntoDocument, showToast, t]);

  const handleMergePdf = useCallback(async () => {
    try {
      const res = await openPdfDialog();
      if (!res) return;
      await loadBytesIntoDocument(res.name, res.path, res.bytes, 'merge');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('error', t('errors.mergeFailed', { reason: msg }));
    }
  }, [loadBytesIntoDocument, showToast, t]);

  // Tauri native drag-and-drop file opening + live hover feedback
  useEffect(() => {
    if (!isTauriEnv()) return;
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        if (event.payload.type === 'enter' || event.payload.type === 'over') {
          setIsDragOver(true);
          return;
        }
        if (event.payload.type === 'leave') {
          setIsDragOver(false);
          return;
        }
        if (event.payload.type !== 'drop') return;
        setIsDragOver(false);
        const firstPdf = event.payload.paths.find((p) =>
          p.toLowerCase().endsWith('.pdf'),
        );
        if (!firstPdf) return;
        try {
          const file = await readPdfFromPath(firstPdf);
          await loadBytesIntoDocument(file.name, file.path, file.bytes, 'open');
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast('error', t('errors.openFailed', { reason: msg }));
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {
        // ignore if webview drag-drop is unavailable
      });
    return () => {
      unlisten?.();
    };
  }, [loadBytesIntoDocument, showToast, t]);

  // Browser HTML5 drag-and-drop fallback
  const handleBrowserDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDragOver(true);
    }
  };

  const handleBrowserDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleBrowserDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.name.toLowerCase().endsWith('.pdf')) return;
    const bytes = new Uint8Array(await file.arrayBuffer());
    await loadBytesIntoDocument(file.name, null, bytes, 'open');
  };

  const handleSave = useCallback(
    async (forceSaveAs = false) => {
      if (docState.present.pages.length === 0) return;
      try {
        const { exportDocumentToPdf } = await import('./lib/pdfExporter');
        const bytes = await exportDocumentToPdf({
          sources: docState.sources,
          pages: docState.present.pages,
          annotationsByPage: docState.present.annotationsByPage,
        });
        const defaultName = docState.fileName || 'pagery-export.pdf';
        const res = await savePdfDialog(
          defaultName,
          bytes,
          forceSaveAs ? null : docState.filePath,
        );
        if (res.saved) {
          dispatch({
            type: 'MARK_SAVED',
            filePath: res.path,
            fileName: res.name,
          });
          showToast('success', t('notifications.saved', { name: res.name }));
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast('error', t('errors.saveFailed', { reason: msg }));
      }
    },
    [docState, showToast, t],
  );

  const handleExtractSelected = useCallback(async () => {
    if (docState.selectedPageIds.length === 0) return;
    try {
      const { extractPagesToPdf } = await import('./lib/pdfExporter');
      const bytes = await extractPagesToPdf(
        {
          sources: docState.sources,
          pages: docState.present.pages,
          annotationsByPage: docState.present.annotationsByPage,
        },
        docState.selectedPageIds,
      );
      const base = (docState.fileName || 'document.pdf').replace(/\.pdf$/i, '');
      const res = await savePdfDialog(`${base}-extracted.pdf`, bytes, null);
      if (res.saved) {
        dispatch({ type: 'CLEAR_PAGE_SELECTION' });
        showToast(
          'success',
          t('notifications.extracted', {
            count: docState.selectedPageIds.length,
            name: res.name,
          }),
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast('error', t('errors.extractFailed', { reason: msg }));
    }
  }, [docState, showToast, t]);

  const handleCompressExport = useCallback(
    async (quality: number) => {
      try {
        const { exportCompressedPdf } = await import('./lib/pdfExporter');
        const bytes = await exportCompressedPdf({
          pages: docState.present.pages,
          quality,
          onProgress: (current, total) => setCompressProgress({ current, total }),
          renderPageToJpeg: async (entry, dpiScale, q) => {
            const proxy = proxies[entry.sourceId];
            if (!proxy) throw new Error('Missing PDF proxy');
            const pdfPage = await proxy.getPage(entry.sourcePageIndex + 1);
            const effRot = normalizeRotation(
              entry.originalRotation + entry.extraRotation,
            );
            const baseViewport = pdfPage.getViewport({ scale: 1, rotation: effRot });
            const safe = computeSafeCanvasSize(
              baseViewport.width,
              baseViewport.height,
              dpiScale,
            );
            const effectiveScale = safe.width / Math.max(1, baseViewport.width);
            const viewport = pdfPage.getViewport({
              scale: effectiveScale,
              rotation: effRot,
            });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            const ctx = enforceSmoothCanvasContext(canvas.getContext('2d')!);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await pdfPage.render({ canvasContext: ctx, viewport }).promise;

            // Bake annotations onto the rasterized page
            const anns = docState.present.annotationsByPage[entry.id] ?? [];
            ctx.save();
            ctx.scale(effectiveScale, effectiveScale);
            for (const ann of anns) {
              ctx.globalAlpha = 1;
              if (ann.type === 'highlight' || ann.type === 'rect' || ann.type === 'whiteout') {
                ctx.globalAlpha = ann.opacity;
                if (ann.fillColor !== 'transparent') {
                  ctx.fillStyle = ann.fillColor;
                  ctx.fillRect(ann.x, ann.y, ann.width, ann.height);
                }
                if (ann.strokeWidth > 0 && ann.strokeColor !== 'transparent') {
                  ctx.strokeStyle = ann.strokeColor;
                  ctx.lineWidth = ann.strokeWidth;
                  ctx.strokeRect(ann.x, ann.y, ann.width, ann.height);
                }
              } else if (ann.type === 'line' || ann.type === 'arrow') {
                ctx.globalAlpha = ann.opacity;
                ctx.strokeStyle = ann.color;
                ctx.lineWidth = ann.strokeWidth;
                ctx.beginPath();
                ctx.moveTo(ann.x1, ann.y1);
                ctx.lineTo(ann.x2, ann.y2);
                ctx.stroke();
                if (ann.type === 'arrow') {
                  const dx = ann.x2 - ann.x1;
                  const dy = ann.y2 - ann.y1;
                  const len = Math.hypot(dx, dy);
                  if (len > 2) {
                    const angle = Math.atan2(dy, dx);
                    const headLen = Math.min(len * 0.45, Math.max(8, ann.strokeWidth * 4.5));
                    const spread = Math.PI / 6.5;
                    ctx.beginPath();
                    ctx.moveTo(ann.x2, ann.y2);
                    ctx.lineTo(
                      ann.x2 - headLen * Math.cos(angle - spread),
                      ann.y2 - headLen * Math.sin(angle - spread),
                    );
                    ctx.moveTo(ann.x2, ann.y2);
                    ctx.lineTo(
                      ann.x2 - headLen * Math.cos(angle + spread),
                      ann.y2 - headLen * Math.sin(angle + spread),
                    );
                    ctx.stroke();
                  }
                }
              } else if (ann.type === 'draw' && ann.points.length >= 2) {
                ctx.globalAlpha = ann.opacity;
                ctx.strokeStyle = ann.color;
                ctx.lineWidth = ann.strokeWidth;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.beginPath();
                ctx.moveTo(ann.points[0].x, ann.points[0].y);
                for (let i = 1; i < ann.points.length; i += 1) {
                  ctx.lineTo(ann.points[i].x, ann.points[i].y);
                }
                ctx.stroke();
              } else if (ann.type === 'text') {
                ctx.globalAlpha = 1;
                if (ann.originalSpan) {
                  const vr = ann.originalSpan.visualRect;
                  const pad =
                    ann.originalSpan.source === 'ocr'
                      ? Math.max(1.5, ann.fontSize * 0.08)
                      : 0.5;
                  ctx.fillStyle = ann.originalSpan.maskColor;
                  ctx.fillRect(
                    vr.x - pad,
                    vr.y - pad,
                    vr.width + pad * 2,
                    vr.height + pad * 2,
                  );
                }
                if (ann.backgroundColor && ann.backgroundColor !== 'transparent') {
                  ctx.fillStyle = ann.backgroundColor;
                  ctx.fillRect(ann.x, ann.y, ann.width, ann.height);
                }
                if (ann.text.trim() !== '') {
                  const textRot = ann.textRotation ?? 0;
                  const isVertical = textRot === 90 || textRot === 270;
                  const localW = isVertical ? ann.height : ann.width;
                  const localH = isVertical ? ann.width : ann.height;
                  const fam = getCssFontFamily(ann.fontFamily ?? 'noto-sans');
                  const padX = ann.originalSpan ? 0 : 3;
                  const padY = ann.originalSpan ? 0 : 2;
                  const lineH =
                    ann.fontSize * (ann.lineHeight ?? (ann.originalSpan ? 1.38 : 1.25));
                  const baseY = ann.baselineOffset ?? padY + ann.fontSize * 0.88;
                  ctx.save();
                  ctx.translate(ann.x + ann.width / 2, ann.y + ann.height / 2);
                  ctx.rotate((textRot * Math.PI) / 180);
                  ctx.translate(-localW / 2, -localH / 2);
                  ctx.fillStyle = ann.color;
                  ctx.font = `${ann.italic ? 'italic ' : ''}${ann.bold ? 'bold ' : ''}${ann.fontSize}px ${fam}`;
                  const lines = ann.text.split('\n');
                  lines.forEach((line, idx) => {
                    const lw = ctx.measureText(line).width;
                    let lx = padX;
                    if (ann.align === 'center') {
                      lx = Math.max(padX, (localW - lw) / 2);
                    } else if (ann.align === 'right') {
                      lx = Math.max(padX, localW - padX - lw);
                    }
                    ctx.fillText(
                      line,
                      lx,
                      baseY + idx * lineH,
                      Math.max(12, localW - padX * 2),
                    );
                  });
                  ctx.restore();
                }
              } else if (ann.type === 'signature') {
                const img = new Image();
                await new Promise<void>((resolve) => {
                  img.onload = () => resolve();
                  img.onerror = () => resolve();
                  img.src = ann.dataUrl;
                });
                ctx.drawImage(img, ann.x, ann.y, ann.width, ann.height);
              }
            }
            ctx.restore();

            const blob = await new Promise<Blob>((resolve, reject) =>
              canvas.toBlob(
                (b) => (b ? resolve(b) : reject(new Error('Canvas encode failed'))),
                'image/jpeg',
                q,
              ),
            );
            return new Uint8Array(await blob.arrayBuffer());
          },
        });

        const base = (docState.fileName || 'document.pdf').replace(/\.pdf$/i, '');
        const res = await savePdfDialog(`${base}-compressed.pdf`, bytes, null);
        if (res.saved) {
          showToast(
            'success',
            t('notifications.compressedSaved', { name: res.name }),
          );
        }
        setCompressModalOpen(false);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast('error', t('errors.saveFailed', { reason: msg }));
      } finally {
        setCompressProgress(null);
      }
    },
    [docState, proxies, showToast, t],
  );

  const selectedAnnotation = useMemo<Annotation | null>(() => {
    if (!docState.selectedAnnotationId) return null;
    for (const list of Object.values(docState.present.annotationsByPage)) {
      const found = list.find((a) => a.id === docState.selectedAnnotationId);
      if (found) return found;
    }
    return null;
  }, [docState.present.annotationsByPage, docState.selectedAnnotationId]);

  const currentPageNumber = useMemo(() => {
    if (!docState.activePageId) return docState.present.pages.length > 0 ? 1 : 0;
    const idx = docState.present.pages.findIndex(
      (p) => p.id === docState.activePageId,
    );
    return idx >= 0 ? idx + 1 : 1;
  }, [docState.activePageId, docState.present.pages]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (signatureModalOpen || compressModalOpen || availableUpdate !== null) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        handleOpenPdf();
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave(e.shiftKey);
        return;
      }
      if (mod && e.key.toLowerCase() === 'z' && !isTyping) {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'REDO' : 'UNDO' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'y' && !isTyping) {
        e.preventDefault();
        dispatch({ type: 'REDO' });
        return;
      }
      if (mod && (e.key === '=' || e.key === '+') && !isTyping) {
        e.preventDefault();
        setZoomMode('custom');
        setZoom((z) => computeStepZoom(z, 'in'));
        return;
      }
      if (mod && e.key === '-' && !isTyping) {
        e.preventDefault();
        setZoomMode('custom');
        setZoom((z) => computeStepZoom(z, 'out'));
        return;
      }
      if (mod && e.key === '0' && !isTyping) {
        e.preventDefault();
        setZoomMode('fitWidth');
        return;
      }
      if (isTyping) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnotation) {
        e.preventDefault();
        dispatch({
          type: 'DELETE_ANNOTATION',
          pageId: selectedAnnotation.pageId,
          annotationId: selectedAnnotation.id,
        });
        return;
      }
      if (e.key === 'Escape') {
        dispatch({ type: 'SELECT_ANNOTATION', annotationId: null });
        setActiveTool('select');
        return;
      }
      if (docState.present.pages.length === 0) return;

      switch (e.key.toLowerCase()) {
        case 'v':
          setActiveTool('select');
          break;
        case 't':
          setActiveTool('text');
          break;
        case 'e':
          setActiveTool('smartText');
          break;
        case 'h':
          setActiveTool('highlight');
          break;
        case 'r':
          setActiveTool(shapeVariant);
          break;
        case 'p':
          setActiveTool('draw');
          break;
        case 's':
          setActiveTool('signature');
          if (!activeSignature) setSignatureModalOpen(true);
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeSignature,
    availableUpdate,
    compressModalOpen,
    docState.present.pages.length,
    handleOpenPdf,
    handleSave,
    selectedAnnotation,
    shapeVariant,
    signatureModalOpen,
  ]);

  const handleChangeZoom = useCallback((next: number, mode?: ZoomMode) => {
    setZoom(next);
    if (mode) setZoomMode(mode);
  }, []);

  const handleStepPage = useCallback(
    (delta: -1 | 1) => {
      const pages = docState.present.pages;
      if (pages.length === 0) return;
      const currentIdx = Math.max(
        0,
        pages.findIndex((p) => p.id === docState.activePageId),
      );
      const nextIdx = Math.max(0, Math.min(pages.length - 1, currentIdx + delta));
      const target = pages[nextIdx];
      if (!target) return;
      dispatch({ type: 'SET_ACTIVE_PAGE', pageId: target.id });
      setScrollTrigger({ pageId: target.id, nonce: Date.now() });
    },
    [docState.activePageId, docState.present.pages],
  );

  const hasDocument = docState.present.pages.length > 0;

  return (
    <div
      onDragEnter={handleBrowserDragEnter}
      onDragLeave={handleBrowserDragLeave}
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleBrowserDrop}
      className="flex h-screen flex-col overflow-hidden bg-[var(--pg-canvas)] text-[var(--pg-text-primary)]"
    >
      <TopToolbar
        hasDocument={hasDocument}
        fileName={docState.fileName}
        isDirty={docState.isDirty}
        canUndo={docState.past.length > 0}
        canRedo={docState.future.length > 0}
        sidebarOpen={sidebarOpen}
        theme={theme}
        onOpen={handleOpenPdf}
        onMerge={handleMergePdf}
        onSave={() => handleSave(false)}
        onSaveAs={() => handleSave(true)}
        onOpenCompress={() => setCompressModalOpen(true)}
        onUndo={() => dispatch({ type: 'UNDO' })}
        onRedo={() => dispatch({ type: 'REDO' })}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onToggleTheme={() => setTheme((m) => (m === 'dark' ? 'light' : 'dark'))}
      />

      {!hasDocument ? (
        <WelcomeScreen onOpenPdf={handleOpenPdf} isDragOver={isDragOver} />
      ) : (
        <>
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <ToolRail
              activeTool={activeTool}
              shapeVariant={shapeVariant}
              onSelectTool={(tool) => {
                setActiveTool(tool);
                if (tool === 'signature' && !activeSignature) {
                  setSignatureModalOpen(true);
                }
              }}
              onSelectShapeVariant={(v) => {
                setShapeVariant(v);
                setActiveTool(v);
              }}
            />

            {sidebarOpen && (
            <ThumbnailSidebar
              pages={docState.present.pages}
              proxies={proxies}
              activePageId={docState.activePageId}
              selectedPageIds={docState.selectedPageIds}
              onSelectPage={(pageId) => {
                dispatch({ type: 'SET_ACTIVE_PAGE', pageId });
                setScrollTrigger({ pageId, nonce: Date.now() });
              }}
              onTogglePageCheck={(pageId) =>
                dispatch({ type: 'TOGGLE_PAGE_SELECTION', pageId })
              }
              onReorder={(fromIndex, toIndex) =>
                dispatch({ type: 'REORDER_PAGES', fromIndex, toIndex })
              }
              onRotatePage={(pageId, delta) =>
                dispatch({ type: 'ROTATE_PAGE', pageId, delta })
              }
              onDuplicatePage={(pageId) =>
                dispatch({ type: 'DUPLICATE_PAGE', pageId, newPageId: makeId('pg') })
              }
              onDeletePage={(pageId) => {
                if (docState.present.pages.length <= 1) {
                  showToast('error', t('errors.lastPageDelete'));
                  return;
                }
                dispatch({ type: 'DELETE_PAGE', pageId });
              }}
              onExtractSelected={handleExtractSelected}
              onMergePdf={handleMergePdf}
            />
          )}

          <DocumentViewer
            pages={docState.present.pages}
            proxies={proxies}
            annotationsByPage={docState.present.annotationsByPage}
            activePageId={docState.activePageId}
            selectedAnnotationId={docState.selectedAnnotationId}
            zoom={zoom}
            zoomMode={zoomMode}
            activeTool={activeTool}
            defaults={toolDefaults}
            activeSignature={activeSignature}
            scrollToPageTrigger={scrollTrigger}
            ocrTrigger={ocrTrigger}
            onActivePageTextStatus={setActivePageTextStatus}
            onChangeZoom={handleChangeZoom}
            onActivePageVisible={(pageId) =>
              dispatch({ type: 'SET_ACTIVE_PAGE', pageId })
            }
            onSelectAnnotation={(annotationId) =>
              dispatch({ type: 'SELECT_ANNOTATION', annotationId })
            }
            onAddAnnotation={(pageId, annotation) =>
              dispatch({ type: 'ADD_ANNOTATION', pageId, annotation })
            }
            onUpdateAnnotation={(pageId, annotationId, patch, recordHistory) =>
              dispatch({
                type: 'UPDATE_ANNOTATION',
                pageId,
                annotationId,
                patch,
                recordHistory,
              })
            }
            onDiscardDirectEdit={(pageId, annotationId) =>
              dispatch({
                type: 'DISCARD_LAST_DIRECT_EDIT',
                pageId,
                annotationId,
              })
            }
            onRequestSignatureModal={() => setSignatureModalOpen(true)}
          />

          <PropertiesPanel
            activeTool={activeTool}
            shapeVariant={shapeVariant}
            selectedAnnotation={selectedAnnotation}
            defaults={toolDefaults}
            activePageTextStatus={activePageTextStatus}
            onScanActivePageOcr={() => {
              const targetPageId =
                docState.activePageId ?? docState.present.pages[0]?.id;
              if (!targetPageId) return;
              setOcrTrigger({ pageId: targetPageId, nonce: Date.now() });
            }}
            onChangeDefaults={(patch) =>
              setToolDefaults((prev) => ({ ...prev, ...patch }))
            }
            onUpdateSelected={(patch) => {
              if (!selectedAnnotation) return;
              let nextPatch: Partial<Annotation> = patch;
              if (selectedAnnotation.type === 'text' && selectedAnnotation.originalSpan) {
                const tp = patch as Partial<import('./types/pdf').TextAnnotation>;
                if (
                  tp.fontFamily !== undefined ||
                  tp.fontSize !== undefined ||
                  tp.bold !== undefined ||
                  tp.italic !== undefined
                ) {
                  const nextFam = tp.fontFamily ?? selectedAnnotation.fontFamily ?? 'noto-sans';
                  const nextSize = tp.fontSize ?? selectedAnnotation.fontSize;
                  const nextBold = tp.bold ?? selectedAnnotation.bold;
                  const nextItalic = tp.italic ?? selectedAnnotation.italic ?? false;
                  const nextMetrics = measureCssFontVerticalMetrics(
                    nextFam,
                    nextSize,
                    nextBold,
                    nextItalic,
                  );
                  const prevBase =
                    selectedAnnotation.baselineOffset ?? selectedAnnotation.fontSize * 0.94;
                  const deltaBase = nextMetrics.cssBaselineFromTop - prevBase;
                  const rot = selectedAnnotation.textRotation ?? 0;
                  const extra: Partial<import('./types/pdf').TextAnnotation> = {
                    baselineOffset: nextMetrics.cssBaselineFromTop,
                    lineHeight: nextMetrics.lineHeightRatio,
                  };
                  if (rot === 0) {
                    extra.y = selectedAnnotation.y - deltaBase;
                    extra.height = Math.max(
                      selectedAnnotation.height,
                      Math.ceil(nextSize * nextMetrics.lineHeightRatio),
                    );
                    if (!selectedAnnotation.text.includes('\n')) {
                      const nextW = Math.ceil(
                        measureCssTextWidth(
                          selectedAnnotation.text,
                          nextSize,
                          nextFam,
                          nextBold,
                          nextItalic,
                        ) + 4,
                      );
                      if (nextW > selectedAnnotation.width) {
                        const pageObj = docState.present.pages.find(
                          (pg) => pg.id === selectedAnnotation.pageId,
                        );
                        const pageVisW = pageObj
                          ? getVisualPageSize(
                              pageObj.cropBox,
                              normalizeRotation(pageObj.originalRotation + pageObj.extraRotation),
                            ).width
                          : Infinity;
                        const clampedW = Math.min(pageVisW, nextW);
                        extra.width = clampedW;
                        const nextAlign = tp.align ?? selectedAnnotation.align;
                        if (nextAlign === 'center') {
                          const cx = selectedAnnotation.x + selectedAnnotation.width / 2;
                          extra.x = Math.max(0, Math.min(pageVisW - clampedW, cx - clampedW / 2));
                        } else if (nextAlign === 'right') {
                          const rEdge = selectedAnnotation.x + selectedAnnotation.width;
                          extra.x = Math.max(0, Math.min(pageVisW - clampedW, rEdge - clampedW));
                        }
                      }
                    }
                  } else if (rot === 180) {
                    extra.y = selectedAnnotation.y + deltaBase;
                  } else if (rot === 90) {
                    extra.x = selectedAnnotation.x + deltaBase;
                  } else if (rot === 270) {
                    extra.x = selectedAnnotation.x - deltaBase;
                  }
                  nextPatch = { ...patch, ...extra };
                }
              }
              dispatch({
                type: 'UPDATE_ANNOTATION',
                pageId: selectedAnnotation.pageId,
                annotationId: selectedAnnotation.id,
                patch: nextPatch,
              });
            }}
            onInsertMathSymbol={(symbol) => {
              const evt = new CustomEvent('pagery:insert-math-symbol', {
                detail: { symbol },
                cancelable: true,
              });
              const notPrevented = window.dispatchEvent(evt);
              if (notPrevented && selectedAnnotation?.type === 'text') {
                dispatch({
                  type: 'UPDATE_ANNOTATION',
                  pageId: selectedAnnotation.pageId,
                  annotationId: selectedAnnotation.id,
                  patch: { text: `${selectedAnnotation.text}${symbol}` },
                });
              }
            }}
            onDeleteSelected={() => {
              if (!selectedAnnotation) return;
              dispatch({
                type: 'DELETE_ANNOTATION',
                pageId: selectedAnnotation.pageId,
                annotationId: selectedAnnotation.id,
              });
            }}
            onSelectShapeVariant={(v) => {
              setShapeVariant(v);
              setActiveTool(v);
            }}
            onOpenSignatureModal={() => setSignatureModalOpen(true)}
          />
          </div>

          <StatusBar
            activeTool={activeTool}
            currentPage={currentPageNumber}
            totalPages={docState.present.pages.length}
            zoom={zoom}
            zoomMode={zoomMode}
            onPrevPage={() => handleStepPage(-1)}
            onNextPage={() => handleStepPage(1)}
            onZoomOut={() => {
              setZoomMode('custom');
              setZoom((z) => computeStepZoom(z, 'out'));
            }}
            onZoomIn={() => {
              setZoomMode('custom');
              setZoom((z) => computeStepZoom(z, 'in'));
            }}
            onResetZoom={() => {
              setZoomMode('custom');
              setZoom(1);
            }}
            onFitWidth={() => setZoomMode('fitWidth')}
            onFitPage={() => setZoomMode('fitPage')}
          />
        </>
      )}

      <SignatureModal
        isOpen={signatureModalOpen}
        savedSignatures={savedSignatures}
        onClose={() => setSignatureModalOpen(false)}
        onSaveAndUse={async (name, dataUrl) => {
          const newSig: SavedSignature = {
            id: makeId('sig'),
            name,
            dataUrl,
            createdAt: Date.now(),
          };
          const list = await persistSignature(newSig);
          setSavedSignatures(list);
          setActiveSignature({ id: newSig.id, dataUrl: newSig.dataUrl });
          setActiveTool('signature');
          setSignatureModalOpen(false);
          showToast('success', t('notifications.signatureSaved'));
        }}
        onUseOnce={(dataUrl) => {
          setActiveSignature({ dataUrl });
          setActiveTool('signature');
          setSignatureModalOpen(false);
        }}
        onSelectSaved={(sig) => {
          setActiveSignature({ id: sig.id, dataUrl: sig.dataUrl });
          setActiveTool('signature');
          setSignatureModalOpen(false);
        }}
        onDeleteSaved={async (id) => {
          const list = await removeSavedSignature(id);
          setSavedSignatures(list);
          if (activeSignature?.id === id) {
            setActiveSignature(list[0] ? { id: list[0].id, dataUrl: list[0].dataUrl } : null);
          }
        }}
      />

      <CompressModal
        isOpen={compressModalOpen}
        totalPages={docState.present.pages.length}
        progress={compressProgress}
        onClose={() => setCompressModalOpen(false)}
        onExport={handleCompressExport}
      />

      <UpdateModal
        updateInfo={availableUpdate}
        installProgress={updateInstallProgress}
        installError={updateInstallError}
        onUpdateNow={async () => {
          if (!availableUpdate) return;
          if (!availableUpdate.downloadUrl || !isTauriEnv()) {
            openReleaseUrl(availableUpdate.releaseUrl).catch(() => {});
            setAvailableUpdate(null);
            return;
          }
          setUpdateInstallError(null);
          setUpdateInstallProgress({
            stage: 'downloading',
            percent: 0,
            stagePercent: 0,
            downloadedBytes: 0,
            totalBytes: availableUpdate.assetSize ?? null,
          });
          try {
            await downloadAndInstallUpdate(
              availableUpdate.downloadUrl,
              availableUpdate.assetSize ?? null,
            );
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            setUpdateInstallProgress(null);
            setUpdateInstallError(
              t('updateModal.installFailed', { reason: msg }),
            );
          }
        }}
        onOpenReleasePage={() => {
          if (availableUpdate) {
            openReleaseUrl(availableUpdate.releaseUrl).catch(() => {});
          }
          setAvailableUpdate(null);
          setUpdateInstallProgress(null);
          setUpdateInstallError(null);
        }}
        onRemindLater={() => {
          setAvailableUpdate(null);
          setUpdateInstallProgress(null);
          setUpdateInstallError(null);
        }}
        onSkipVersion={() => {
          if (availableUpdate) {
            setSkippedUpdateVersion(availableUpdate.latestVersion);
          }
          setAvailableUpdate(null);
          setUpdateInstallProgress(null);
          setUpdateInstallError(null);
        }}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
};

export const App: React.FC = () => (
  <I18nProvider>
    <PageryWorkspace />
  </I18nProvider>
);

export default App;
