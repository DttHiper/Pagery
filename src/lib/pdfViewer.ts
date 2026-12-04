import {
  GlobalWorkerOptions,
  Util,
  getDocument,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PdfBox, Rotation, TextSpanBox } from '../types/pdf';
import { normalizeRotation } from './pdfCoordinates';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export class PdfLoadError extends Error {
  public readonly code: 'PASSWORD_REQUIRED' | 'CORRUPTED_PDF';

  constructor(code: 'PASSWORD_REQUIRED' | 'CORRUPTED_PDF', message: string) {
    super(message);
    this.name = 'PdfLoadError';
    this.code = code;
  }
}

export function enforceSmoothCanvasContext(
  ctx: CanvasRenderingContext2D,
): CanvasRenderingContext2D {
  // Remove any previous own-property override before configuring native state
  if (Object.prototype.hasOwnProperty.call(ctx, 'imageSmoothingEnabled')) {
    delete (ctx as unknown as Record<string, unknown>).imageSmoothingEnabled;
  }
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) {
    ctx.imageSmoothingQuality = 'high';
  }
  try {
    Object.defineProperty(ctx, 'imageSmoothingEnabled', {
      configurable: true,
      get: () => true,
      set: () => {
        // Prevent PDF.js from disabling smoothing on upscaled images so
        // rendered output matches native PDF viewers (macOS Preview / Acrobat).
      },
    });
  } catch {
    // Ignore if host environment disallows overriding the property
  }
  return ctx;
}

export async function loadPdfProxy(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  try {
    // Pass a defensive copy so PDF.js worker transfer never detaches caller bytes.
    const loadingTask = getDocument({
      data: bytes.slice(),
      isEvalSupported: false,
      useSystemFonts: false,
    });
    return await loadingTask.promise;
  } catch (err: unknown) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err);
    if (
      name === 'PasswordException' ||
      msg.toLowerCase().includes('password') ||
      msg.toLowerCase().includes('encrypted')
    ) {
      throw new PdfLoadError('PASSWORD_REQUIRED', msg);
    }
    throw new PdfLoadError('CORRUPTED_PDF', msg);
  }
}

export interface ExtractedPageMeta {
  pageIndex: number;
  originalRotation: Rotation;
  cropBox: PdfBox;
}

export async function extractPagesMetadata(
  proxy: PDFDocumentProxy,
): Promise<ExtractedPageMeta[]> {
  const pages: ExtractedPageMeta[] = [];
  for (let i = 1; i <= proxy.numPages; i += 1) {
    const page = await proxy.getPage(i);
    const [x1, y1, x2, y2] = page.view;
    pages.push({
      pageIndex: i - 1,
      originalRotation: normalizeRotation(page.rotate),
      cropBox: {
        x: x1,
        y: y1,
        width: Math.max(1, x2 - x1),
        height: Math.max(1, y2 - y1),
      },
    });
  }
  return pages;
}

export interface RawTextContentItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

function quantizeAngleToRotation(rad: number): Rotation {
  const deg = (rad * 180) / Math.PI;
  const snapped = Math.round(deg / 90) * 90;
  return normalizeRotation(snapped);
}

/**
 * Transforms raw PDF.js text content items into merged, clickable visual
 * bounding boxes in unscaled top-left viewport coordinates, accurately handling
 * all page rotations (0 / 90 / 180 / 270), rotated text runs, and CropBox offsets.
 */
export function buildSmartTextSpans(
  items: ReadonlyArray<RawTextContentItem>,
  viewportTransform: number[],
): TextSpanBox[] {
  interface OrientedRun {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize: number;
    textRotation: Rotation;
    alongStart: number;
    alongEnd: number;
    perpBaseline: number;
  }

  const runs: OrientedRun[] = [];
  for (const item of items) {
    if (!item.str || !item.str.trim()) continue;
    const tx = Util.transform(viewportTransform, item.transform);
    const lenX = Math.hypot(tx[0], tx[1]);
    const lenY = Math.hypot(tx[2], tx[3]);
    const fontSize = Math.max(6, lenY || lenX || item.height || 12);

    // Reading unit vector along baseline in visual viewport space
    const ux = lenX > 1e-6 ? tx[0] / lenX : 1;
    const uy = lenX > 1e-6 ? tx[1] / lenX : 0;

    // Ascender ("up" from baseline) unit vector in visual viewport space
    const vx = lenY > 1e-6 ? tx[2] / lenY : uy;
    const vy = lenY > 1e-6 ? tx[3] / lenY : -ux;

    const advance = Math.max(4, Math.abs(item.width));
    const ascent = fontSize * 0.88;
    const descent = fontSize * 0.22;

    const ox = tx[4];
    const oy = tx[5];

    // 4 corners of the oriented glyph box in visual viewport coordinates
    const c1x = ox - descent * vx;
    const c1y = oy - descent * vy;
    const c2x = ox + ascent * vx;
    const c2y = oy + ascent * vy;
    const c3x = c2x + advance * ux;
    const c3y = c2y + advance * uy;
    const c4x = c1x + advance * ux;
    const c4y = c1y + advance * uy;

    const minX = Math.min(c1x, c2x, c3x, c4x);
    const maxX = Math.max(c1x, c2x, c3x, c4x);
    const minY = Math.min(c1y, c2y, c3y, c4y);
    const maxY = Math.max(c1y, c2y, c3y, c4y);

    const textRotation = quantizeAngleToRotation(Math.atan2(uy, ux));
    const alongStart = ox * ux + oy * uy;
    const alongEnd = alongStart + advance;
    const perpBaseline = ox * vx + oy * vy;

    runs.push({
      text: item.str,
      x: minX,
      y: minY,
      width: Math.max(4, maxX - minX),
      height: Math.max(4, maxY - minY),
      fontSize,
      textRotation,
      alongStart,
      alongEnd,
      perpBaseline,
    });
  }

  // Group by orientation, then baseline line, then reading order along that line
  runs.sort((a, b) => {
    if (a.textRotation !== b.textRotation) {
      return a.textRotation - b.textRotation;
    }
    const dPerp = b.perpBaseline - a.perpBaseline;
    if (Math.abs(dPerp) > Math.max(3, Math.min(a.fontSize, b.fontSize) * 0.3)) {
      return dPerp;
    }
    return a.alongStart - b.alongStart;
  });

  const merged: Array<
    TextSpanBox & { alongEnd: number; perpBaseline: number }
  > = [];

  for (const run of runs) {
    const prev = merged[merged.length - 1];
    if (prev && prev.textRotation === run.textRotation) {
      const sameLine =
        Math.abs(prev.perpBaseline - run.perpBaseline) <=
        Math.max(3, prev.fontSize * 0.3);
      const gap = run.alongStart - prev.alongEnd;
      const similarSize = Math.abs(prev.fontSize - run.fontSize) <= 2.5;
      if (sameLine && similarSize && gap >= -4 && gap <= run.fontSize * 0.9) {
        const spacer =
          gap > run.fontSize * 0.18 &&
          !prev.text.endsWith(' ') &&
          !run.text.startsWith(' ')
            ? ' '
            : '';
        prev.text = `${prev.text}${spacer}${run.text}`;
        const newRight = Math.max(prev.x + prev.width, run.x + run.width);
        const newBottom = Math.max(prev.y + prev.height, run.y + run.height);
        prev.x = Math.min(prev.x, run.x);
        prev.y = Math.min(prev.y, run.y);
        prev.width = newRight - prev.x;
        prev.height = newBottom - prev.y;
        prev.alongEnd = Math.max(prev.alongEnd, run.alongEnd);
        continue;
      }
    }

    merged.push({
      id: `span-${merged.length}`,
      text: run.text,
      x: run.x,
      y: run.y,
      width: run.width,
      height: run.height,
      fontSize: Math.round(run.fontSize * 10) / 10,
      textRotation: run.textRotation,
      alongEnd: run.alongEnd,
      perpBaseline: run.perpBaseline,
    });
  }

  return merged.map(({ alongEnd: _ae, perpBaseline: _pb, ...span }) => span);
}

/**
 * Extracts clickable merged text runs from a PDF.js page in unscaled visual
 * top-left coordinates matching the given effective rotation.
 */
export async function extractSmartTextSpans(
  page: PDFPageProxy,
  rotation: Rotation,
): Promise<TextSpanBox[]> {
  const viewport = page.getViewport({ scale: 1, rotation });
  const textContent = await page.getTextContent();
  const rawItems: RawTextContentItem[] = [];
  for (const item of textContent.items) {
    if ('str' in item) {
      rawItems.push({
        str: item.str,
        transform: item.transform,
        width: item.width,
        height: item.height,
      });
    }
  }
  return buildSmartTextSpans(rawItems, viewport.transform);
}

/**
 * Samples pixels immediately around a text span on the rendered PDF canvas to
 * determine the local background color for clean Smart Text Edit whiteout.
 */
export function sampleCanvasBackgroundColor(
  canvas: HTMLCanvasElement,
  rectInCssPx: { x: number; y: number; width: number; height: number },
  dpr: number,
): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#ffffff';

  const pad = Math.max(2, Math.round(3 * dpr));
  const x0 = Math.max(0, Math.round(rectInCssPx.x * dpr));
  const y0 = Math.max(0, Math.round(rectInCssPx.y * dpr));
  const x1 = Math.min(canvas.width - 1, Math.round((rectInCssPx.x + rectInCssPx.width) * dpr));
  const y1 = Math.min(canvas.height - 1, Math.round((rectInCssPx.y + rectInCssPx.height) * dpr));

  const sampleCoords: Array<[number, number]> = [];
  const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 4));

  const topY = Math.max(0, y0 - pad);
  const botY = Math.min(canvas.height - 1, y1 + pad);
  for (let x = x0; x <= x1; x += stepX) {
    sampleCoords.push([x, topY], [x, botY]);
  }
  const leftX = Math.max(0, x0 - pad);
  const rightX = Math.min(canvas.width - 1, x1 + pad);
  for (let y = y0; y <= y1; y += stepY) {
    sampleCoords.push([leftX, y], [rightX, y]);
  }

  if (sampleCoords.length === 0) return '#ffffff';

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (const [sx, sy] of sampleCoords) {
    const data = ctx.getImageData(sx, sy, 1, 1).data;
    if (data[3] > 20) {
      rs.push(data[0]);
      gs.push(data[1]);
      bs.push(data[2]);
    }
  }

  if (rs.length === 0) return '#ffffff';
  const median = (arr: number[]) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(median(rs))}${toHex(median(gs))}${toHex(median(bs))}`;
}
