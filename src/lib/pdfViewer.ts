import {
  GlobalWorkerOptions,
  Util,
  getDocument,
  type PDFDocumentProxy,
  type PDFPageProxy,
} from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { FontFamily, PdfBox, Rotation, TextSpanBox } from '../types/pdf';
import { getCssFontFamily } from './fontCatalog';
import {
  classifyVisualFontFromCanvas,
  detectSpanTextAlignment,
  ensureAllCatalogFontsLoaded,
  matchPdfFontStyleDetailed,
  matchVisualFontFromCanvasAsync,
  type ResolvedPdfFontMeta,
} from './fontMatcher';
import { normalizeRotation, uiPointToPdfPoint } from './pdfCoordinates';
import type { OcrTextBox } from './platform';

if (!import.meta.env.SSR) GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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
      standardFontDataUrl: import.meta.env.SSR
        ? process.cwd() + '/node_modules/pdfjs-dist/standard_fonts/'
        : import.meta.env.BASE_URL,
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
  fontName?: string;
}

export function detectFontStyle(
  fontName: string,
  styleFontFamily?: string,
  loadedFontName?: string,
): { fontFamily: FontFamily; bold: boolean; italic: boolean } {
  const combined = `${fontName} ${styleFontFamily ?? ''} ${loadedFontName ?? ''}`.toLowerCase();

  let fontFamily: FontFamily = 'sans';
  if (
    /mono|courier|consolas|menlo|fira\s?code|jetbrains|cmtt|inconsolata|dejavu\s?sans\s?mono/.test(
      combined,
    )
  ) {
    fontFamily = 'mono';
  } else if (
    /times|(?<!sans-)serif|georgia|garamond|cambria|palatino|cmr|cmmi|cmbx|cmti|cmsy|lmroman|nimbus\s?rom|minion|charter|bookman|century|roman|caladea|libertine|stix|symbol|tnr/.test(
      combined,
    )
  ) {
    fontFamily = 'serif';
  }

  const bold = /bold|black|heavy|semibold|demi|cmbx|700|800|900/.test(combined);
  const italic = /italic|oblique|slant|cmmi|cmti|cmsl/.test(combined);
  return { fontFamily, bold, italic };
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
  styles?: Record<string, { fontFamily?: string }>,
  resolvedFontNames?: Record<string, string>,
  resolvedFontMeta?: Record<string, ResolvedPdfFontMeta>,
  visualWidth?: number,
): TextSpanBox[] {
  interface OrientedRun {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize: number;
    textRotation: Rotation;
    fontFamily: FontFamily;
    bold: boolean;
    italic: boolean;
    pdfRect: PdfBox;
    rawOrigin: { x: number; y: number };
    alongStart: number;
    alongEnd: number;
    perpBaseline: number;
    baselineOffset: number;
    matchedFontId: FontFamily;
    fontMatchExact: boolean;
  }

  const vpScale = Math.hypot(viewportTransform[0] ?? 1, viewportTransform[1] ?? 0) || 1;

  // Compute an aggregate average character-width ratio per PDF fontKey so all
  // runs belonging to the same PDF font resolve to the exact same catalog font
  // and merge cleanly across words.
  const fontRatioAcc = new Map<string, { sum: number; count: number }>();
  for (const item of items) {
    if (!item.str || !item.str.trim() || !item.transform || item.transform.length < 6) continue;
    const tx = Util.transform(viewportTransform, item.transform);
    const fs = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.hypot(tx[0], tx[1]) || item.height || 12);
    if (Math.abs(item.width) > 0.05 && item.str.length >= 2) {
      const fk = item.fontName ?? '';
      const ratio = (Math.abs(item.width) * vpScale) / (item.str.length * fs);
      const acc = fontRatioAcc.get(fk) ?? { sum: 0, count: 0 };
      acc.sum += ratio;
      acc.count += 1;
      fontRatioAcc.set(fk, acc);
    }
  }

  const runs: OrientedRun[] = [];
  for (const item of items) {
    if (!item.str || !item.str.trim()) continue;
    if (
      !item.transform ||
      item.transform.length < 6 ||
      item.transform.some((n) => !Number.isFinite(n))
    ) {
      continue;
    }
    const tx = Util.transform(viewportTransform, item.transform);
    const lenX = Math.hypot(tx[0], tx[1]);
    const lenY = Math.hypot(tx[2], tx[3]);
    const fontSize = Math.max(6, lenY || lenX || item.height || 12);

    // Reading unit vector along baseline in visual viewport space
    const ux = lenX > 1e-6 ? tx[0] / lenX : 1;
    const uy = lenX > 1e-6 ? tx[1] / lenX : 0;

    // Canonical perpendicular ("up" from baseline in top-left screen coords)
    const px = uy;
    const py = -ux;

    // Ascender ("up" from baseline) unit vector in visual viewport space
    let vx = lenY > 1e-6 ? tx[2] / lenY : px;
    let vy = lenY > 1e-6 ? tx[3] / lenY : py;
    if (vx * px + vy * py < 0) {
      vx = -vx;
      vy = -vy;
    }

    const rawAdvance =
      Math.abs(item.width) > 0.05
        ? Math.abs(item.width)
        : Math.max(4, (fontSize / vpScale) * 0.48 * item.str.length);
    const advance =
      Math.abs(item.width) > 0.05
        ? Math.abs(item.width) * vpScale
        : Math.max(4, fontSize * 0.48 * item.str.length);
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
    const perpBaseline = ox * px + oy * py;

    const fontKey = item.fontName ?? '';
    const ratioEntry = fontRatioAcc.get(fontKey);
    const avgRatio =
      ratioEntry && ratioEntry.count > 0
        ? ratioEntry.sum / ratioEntry.count
        : undefined;
    const fontStyle = matchPdfFontStyleDetailed(
      fontKey,
      styles?.[fontKey]?.fontFamily,
      resolvedFontNames?.[fontKey],
      item.str,
      avgRatio,
      resolvedFontMeta?.[fontKey],
    );

    const baselineOffset =
      textRotation === 0
        ? oy - minY
        : textRotation === 180
          ? maxY - oy
          : textRotation === 90
            ? maxX - ox
            : ox - minX;

    const rawX = item.transform[4] ?? 0;
    const rawY = item.transform[5] ?? 0;
    const rawLenX = Math.hypot(item.transform[0] ?? 1, item.transform[1] ?? 0);
    const rawLenY = Math.hypot(item.transform[2] ?? 0, item.transform[3] ?? 1);
    const rux = rawLenX > 1e-6 ? (item.transform[0] ?? 1) / rawLenX : 1;
    const ruy = rawLenX > 1e-6 ? (item.transform[1] ?? 0) / rawLenX : 0;
    const rvx = rawLenY > 1e-6 ? (item.transform[2] ?? 0) / rawLenY : -ruy;
    const rvy = rawLenY > 1e-6 ? (item.transform[3] ?? 1) / rawLenY : rux;
    const rawAscent = (fontSize / vpScale) * 0.88;
    const rawDescent = (fontSize / vpScale) * 0.22;
    const rc1x = rawX - rawDescent * rvx;
    const rc1y = rawY - rawDescent * rvy;
    const rc2x = rawX + rawAscent * rvx;
    const rc2y = rawY + rawAscent * rvy;
    const rc3x = rc2x + rawAdvance * rux;
    const rc3y = rc2y + rawAdvance * ruy;
    const rc4x = rc1x + rawAdvance * rux;
    const rc4y = rc1y + rawAdvance * ruy;
    const pMinX = Math.min(rc1x, rc2x, rc3x, rc4x);
    const pMaxX = Math.max(rc1x, rc2x, rc3x, rc4x);
    const pMinY = Math.min(rc1y, rc2y, rc3y, rc4y);
    const pMaxY = Math.max(rc1y, rc2y, rc3y, rc4y);

    runs.push({
      text: item.str,
      x: minX,
      y: minY,
      width: Math.max(4, maxX - minX),
      height: Math.max(4, maxY - minY),
      fontSize,
      textRotation,
      fontFamily: fontStyle.fontFamily,
      bold: fontStyle.bold,
      italic: fontStyle.italic,
      pdfRect: {
        x: pMinX,
        y: pMinY,
        width: Math.max(4, pMaxX - pMinX),
        height: Math.max(4, pMaxY - pMinY),
      },
      rawOrigin: { x: rawX, y: rawY },
      alongStart,
      alongEnd,
      perpBaseline,
      baselineOffset,
      matchedFontId: fontStyle.fontFamily,
      fontMatchExact: fontStyle.exact,
    });
  }

const PDF_SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  n: 'ⁿ', i: 'ⁱ',
};

const PDF_SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ',
  m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ',
  u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
};

function mapCharsToScript(text: string, table: Record<string, string>): string | null {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 4) return null;
  let out = '';
  for (const ch of trimmed) {
    const mapped = table[ch];
    if (!mapped) return null;
    out += mapped;
  }
  return out;
}

function attachInlineScriptsAndDiacritics(runs: OrientedRun[]): OrientedRun[] {
  if (runs.length < 2) return runs;
  const absorbed = new Uint8Array(runs.length);

  // 1. Attach standalone combining diacritics (e.g. U+0305 combining overline in vector notation "𝑎̅")
  for (let i = 0; i < runs.length; i += 1) {
    if (absorbed[i]) continue;
    const r = runs[i];
    if (!/^[\u0300-\u036F]+$/.test(r.text.trim())) continue;
    let bestBase = -1;
    let bestDist = Infinity;
    for (let j = 0; j < runs.length; j += 1) {
      if (i === j || absorbed[j]) continue;
      const b = runs[j];
      if (b.textRotation !== r.textRotation) continue;
      if (Math.abs(b.perpBaseline - r.perpBaseline) > Math.max(4, b.fontSize * 0.45)) continue;
      const dx = Math.min(Math.abs(r.alongStart - b.alongEnd), Math.abs(r.alongStart - b.alongStart));
      if (r.alongStart >= b.alongStart - b.fontSize * 0.3 && r.alongStart <= b.alongEnd + b.fontSize * 0.35 && dx < bestDist) {
        bestDist = dx;
        bestBase = j;
      }
    }
    if (bestBase >= 0) {
      const b = runs[bestBase];
      b.text = `${b.text}${r.text.trim()}`;
      const newRight = Math.max(b.x + b.width, r.x + r.width);
      const newBottom = Math.max(b.y + b.height, r.y + r.height);
      const oldY = b.y;
      b.x = Math.min(b.x, r.x);
      b.y = Math.min(b.y, r.y);
      b.width = newRight - b.x;
      b.height = newBottom - b.y;
      if (b.textRotation === 0) b.baselineOffset += oldY - b.y;
      b.alongEnd = Math.max(b.alongEnd, r.alongEnd);
      absorbed[i] = 1;
    }
  }

  // 2. Attach inline superscript/subscript runs (e.g. "𝑥²", "M₁", "𝑓₁", "(𝑎̅ + 𝑏̅)²")
  //    while leaving vertically stacked fraction numerators/denominators untouched.
  for (let i = 0; i < runs.length; i += 1) {
    if (absorbed[i]) continue;
    const r = runs[i];
    const supMapped = mapCharsToScript(r.text, PDF_SUPERSCRIPT_MAP);
    const subMapped = mapCharsToScript(r.text, PDF_SUBSCRIPT_MAP);
    if (!supMapped && !subMapped) continue;

    // Find immediately preceding larger base run on the left
    let bestBase = -1;
    let bestGap = Infinity;
    let isSup = false;
    for (let j = 0; j < runs.length; j += 1) {
      if (i === j || absorbed[j]) continue;
      const b = runs[j];
      if (b.textRotation !== r.textRotation) continue;
      if (r.fontSize > b.fontSize * 0.85) continue;
      const gap = r.alongStart - b.alongEnd;
      if (gap < -b.fontSize * 0.32 || gap > b.fontSize * 0.42) continue;
      const dPerp = r.perpBaseline - b.perpBaseline;
      const matchSup = supMapped !== null && dPerp >= b.fontSize * 0.14 && dPerp <= b.fontSize * 0.72;
      const matchSub = subMapped !== null && dPerp <= -b.fontSize * 0.12 && dPerp >= -b.fontSize * 0.55;
      if (!matchSup && !matchSub) continue;
      if (Math.abs(gap) < bestGap) {
        bestGap = Math.abs(gap);
        bestBase = j;
        isSup = matchSup;
      }
    }
    if (bestBase < 0) continue;

    // Exclude stacked fraction parts: if another same-sized run sits directly above or below `r`
    // at overlapping X without sharing `bestBase`, do not absorb `r` as a script.
    let hasFractionPartner = false;
    for (let k = 0; k < runs.length; k += 1) {
      if (k === i || k === bestBase || absorbed[k]) continue;
      const o = runs[k];
      if (o.textRotation !== r.textRotation) continue;
      const sizeRatio = o.fontSize / Math.max(1, r.fontSize);
      if (sizeRatio < 0.78 || sizeRatio > 1.28) continue;
      const overlapX = Math.min(r.alongEnd, o.alongEnd) - Math.max(r.alongStart, o.alongStart);
      if (overlapX <= 0) continue;
      const vDist = Math.abs(o.perpBaseline - r.perpBaseline);
      if (vDist >= r.fontSize * 0.8 && vDist <= r.fontSize * 2.4) {
        hasFractionPartner = true;
        break;
      }
    }
    if (hasFractionPartner) continue;

    const b = runs[bestBase];
    const mapped = isSup ? supMapped! : subMapped!;
    b.text = `${b.text}${mapped}`;
    const newRight = Math.max(b.x + b.width, r.x + r.width);
    const newBottom = Math.max(b.y + b.height, r.y + r.height);
    const oldY = b.y;
    b.x = Math.min(b.x, r.x);
    b.y = Math.min(b.y, r.y);
    b.width = newRight - b.x;
    b.height = newBottom - b.y;
    if (b.textRotation === 0) b.baselineOffset += oldY - b.y;
    const pRight = Math.max(b.pdfRect.x + b.pdfRect.width, r.pdfRect.x + r.pdfRect.width);
    const pTop = Math.max(b.pdfRect.y + b.pdfRect.height, r.pdfRect.y + r.pdfRect.height);
    b.pdfRect.x = Math.min(b.pdfRect.x, r.pdfRect.x);
    b.pdfRect.y = Math.min(b.pdfRect.y, r.pdfRect.y);
    b.pdfRect.width = pRight - b.pdfRect.x;
    b.pdfRect.height = pTop - b.pdfRect.y;
    b.alongEnd = Math.max(b.alongEnd, r.alongEnd);
    absorbed[i] = 1;
  }

  return runs.filter((_, idx) => !absorbed[idx]);
}

  const normalizedRuns = attachInlineScriptsAndDiacritics(runs);

  // Group by orientation, then baseline line, then reading order along that line
  normalizedRuns.sort((a, b) => {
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

  for (const run of normalizedRuns) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.textRotation === run.textRotation &&
      prev.fontFamily === run.fontFamily &&
      prev.bold === run.bold &&
      prev.italic === run.italic
    ) {
      const sameLine =
        Math.abs(prev.perpBaseline - run.perpBaseline) <=
        Math.max(3, prev.fontSize * 0.3);
      const gap = run.alongStart - prev.alongEnd;
      const maxFont = Math.max(prev.fontSize, run.fontSize);
      const similarSize =
        Math.abs(prev.fontSize - run.fontSize) <= Math.max(2.5, maxFont * 0.12);
      if (
        sameLine &&
        similarSize &&
        gap >= -Math.max(4, run.fontSize * 0.35) &&
        gap <= run.fontSize * 0.85
      ) {
        const spacer =
          gap > run.fontSize * 0.18 &&
          !prev.text.endsWith(' ') &&
          !run.text.startsWith(' ')
            ? ' '
            : '';
        prev.text = `${prev.text}${spacer}${run.text}`;
        const oldMinX = prev.x;
        const oldMinY = prev.y;
        const oldMaxX = prev.x + prev.width;
        const oldMaxY = prev.y + prev.height;
        const newRight = Math.max(oldMaxX, run.x + run.width);
        const newBottom = Math.max(oldMaxY, run.y + run.height);
        prev.x = Math.min(oldMinX, run.x);
        prev.y = Math.min(oldMinY, run.y);
        prev.width = newRight - prev.x;
        prev.height = newBottom - prev.y;
        if (prev.baselineOffset !== undefined) {
          if (prev.textRotation === 0) {
            prev.baselineOffset += oldMinY - prev.y;
          } else if (prev.textRotation === 180) {
            prev.baselineOffset += newBottom - oldMaxY;
          } else if (prev.textRotation === 90) {
            prev.baselineOffset += newRight - oldMaxX;
          } else {
            prev.baselineOffset += oldMinX - prev.x;
          }
        }

        const pRight = Math.max(
          prev.pdfRect.x + prev.pdfRect.width,
          run.pdfRect.x + run.pdfRect.width,
        );
        const pTop = Math.max(
          prev.pdfRect.y + prev.pdfRect.height,
          run.pdfRect.y + run.pdfRect.height,
        );
        prev.pdfRect.x = Math.min(prev.pdfRect.x, run.pdfRect.x);
        prev.pdfRect.y = Math.min(prev.pdfRect.y, run.pdfRect.y);
        prev.pdfRect.width = pRight - prev.pdfRect.x;
        prev.pdfRect.height = pTop - prev.pdfRect.y;
        prev.rawOrigins.push(run.rawOrigin);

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
      fontFamily: run.fontFamily,
      bold: run.bold,
      italic: run.italic,
      pdfRect: { ...run.pdfRect },
      rawOrigins: [run.rawOrigin],
      source: 'pdf',
      baselineOffset: run.baselineOffset,
      matchedFontId: run.matchedFontId,
      fontMatchExact: run.fontMatchExact,
      alongEnd: run.alongEnd,
      perpBaseline: run.perpBaseline,
    });
  }

  const cleaned: TextSpanBox[] = merged.map(({ alongEnd: _ae, perpBaseline: _pb, ...span }) => span);
  if (visualWidth && visualWidth > 0) {
    for (const span of cleaned) {
      span.align = detectSpanTextAlignment(span, cleaned, visualWidth);
    }
  }
  return cleaned;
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
  // Ensure PDF.js resolves embedded font descriptors into page.commonObjs / page.objs
  // before inspecting font names (getTextContent alone does not populate commonObjs).
  await page.getOperatorList().catch(() => undefined);
  const textContent = await page.getTextContent();
  const rawItems: RawTextContentItem[] = [];
  const resolvedFontNames: Record<string, string> = {};
  const resolvedFontMeta: Record<string, ResolvedPdfFontMeta> = {};

  interface PdfJsFontObj {
    name?: string;
    fallbackName?: string;
    bold?: boolean;
    black?: boolean;
    italic?: boolean;
    isSerifFont?: boolean;
    isMonospace?: boolean;
  }

  for (const item of textContent.items) {
    if ('str' in item) {
      const fontName = item.fontName;
      if (fontName && !(fontName in resolvedFontMeta)) {
        try {
          let obj: PdfJsFontObj | null = null;
          if (page.commonObjs.has(fontName)) {
            obj = page.commonObjs.get(fontName) as PdfJsFontObj | null;
          } else if (page.objs.has(fontName)) {
            obj = page.objs.get(fontName) as PdfJsFontObj | null;
          }
          if (obj) {
            if (obj.name) resolvedFontNames[fontName] = obj.name;
            resolvedFontMeta[fontName] = {
              name: obj.name,
              fallbackName: obj.fallbackName,
              bold: Boolean(obj.bold || obj.black),
              italic: Boolean(obj.italic),
              isSerifFont: Boolean(obj.isSerifFont),
              isMonospace: Boolean(obj.isMonospace),
            };
          }
        } catch {
          // ignore unresolved font objects
        }
      }
      rawItems.push({
        str: item.str,
        transform: item.transform,
        width: item.width,
        height: item.height,
        fontName,
      });
    }
  }
  return buildSmartTextSpans(
    rawItems,
    viewport.transform,
    textContent.styles as Record<string, { fontFamily?: string }> | undefined,
    resolvedFontNames,
    resolvedFontMeta,
    viewport.width,
  );
}

/**
 * Converts normalized `[0..1]` top-left OS OCR detections into clickable
 * `TextSpanBox` entries in unscaled visual page coordinates, with rotation-invariant
 * `pdfRect` bounds and `source: 'ocr'`.
 */
export function buildOcrTextSpans(
  boxes: ReadonlyArray<OcrTextBox>,
  visualWidth: number,
  visualHeight: number,
  cropBox: PdfBox,
  rotation: Rotation,
): TextSpanBox[] {
  const spans: TextSpanBox[] = [];
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    const text = b.text.trim();
    if (!text) continue;
    const x = Math.max(0, Math.min(visualWidth, b.x * visualWidth));
    const y = Math.max(0, Math.min(visualHeight, b.y * visualHeight));
    const width = Math.max(4, Math.min(visualWidth - x, b.width * visualWidth));
    const height = Math.max(4, Math.min(visualHeight - y, b.height * visualHeight));
    const fontSize = Math.max(6, Math.round(height * 0.82 * 10) / 10);
    const baselineOffset = Math.round(height * 0.76 * 10) / 10;

    const p1 = uiPointToPdfPoint(x, y, cropBox, rotation);
    const p2 = uiPointToPdfPoint(x + width, y, cropBox, rotation);
    const p3 = uiPointToPdfPoint(x + width, y + height, cropBox, rotation);
    const p4 = uiPointToPdfPoint(x, y + height, cropBox, rotation);
    const pMinX = Math.min(p1.x, p2.x, p3.x, p4.x);
    const pMaxX = Math.max(p1.x, p2.x, p3.x, p4.x);
    const pMinY = Math.min(p1.y, p2.y, p3.y, p4.y);
    const pMaxY = Math.max(p1.y, p2.y, p3.y, p4.y);

    spans.push({
      id: `ocr-span-${i}`,
      text,
      x,
      y,
      width,
      height,
      fontSize,
      textRotation: 0,
      fontFamily: 'noto-sans',
      bold: false,
      italic: false,
      pdfRect: {
        x: pMinX,
        y: pMinY,
        width: Math.max(4, pMaxX - pMinX),
        height: Math.max(4, pMaxY - pMinY),
      },
      rawOrigins: [],
      source: 'ocr',
      baselineOffset,
      matchedFontId: 'noto-sans',
    });
  }
  return spans;
}

/**
 * Refines OCR text spans directly against rendered canvas ink pixels:
 * - Tightens box bounds to exact outermost anti-aliased glyph pixels
 * - Computes anatomy-aware fontSize and exact typographic baselineOffset
 * - Automatically classifies the closest bundled font (serif/sans/mono/math, bold, italic)
 */
export function refineOcrSpansWithCanvas(
  boxes: ReadonlyArray<OcrTextBox>,
  canvas: HTMLCanvasElement,
  visualWidth: number,
  visualHeight: number,
  cropBox: PdfBox,
  rotation: Rotation,
): TextSpanBox[] {
  const baseSpans = buildOcrTextSpans(boxes, visualWidth, visualHeight, cropBox, rotation);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
    return baseSpans;
  }

  const scaleX = canvas.width / Math.max(1, visualWidth);
  const scaleY = canvas.height / Math.max(1, visualHeight);

  const refined = baseSpans.map((span) => {
    const padX = Math.max(2, Math.round(span.height * 0.14 * scaleX));
    const padY = Math.max(2, Math.round(span.height * 0.16 * scaleY));
    const sx0 = Math.max(0, Math.floor(span.x * scaleX) - padX);
    const sy0 = Math.max(0, Math.floor(span.y * scaleY) - padY);
    const sx1 = Math.min(canvas.width, Math.ceil((span.x + span.width) * scaleX) + padX);
    const sy1 = Math.min(canvas.height, Math.ceil((span.y + span.height) * scaleY) + padY);
    const sw = sx1 - sx0;
    const sh = sy1 - sy0;

    let inkX = span.x;
    let inkY = span.y;
    let inkW = span.width;
    let inkH = span.height;

    if (sw >= 4 && sh >= 4) {
      const data = ctx.getImageData(sx0, sy0, sw, sh).data;
      // Border median background estimate
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      for (let x = 0; x < sw; x += Math.max(1, Math.floor(sw / 12))) {
        const t = x * 4;
        const b = ((sh - 1) * sw + x) * 4;
        rs.push(data[t], data[b]);
        gs.push(data[t + 1], data[b + 1]);
        bs.push(data[t + 2], data[b + 2]);
      }
      rs.sort((a, b) => a - b);
      gs.sort((a, b) => a - b);
      bs.sort((a, b) => a - b);
      const mid = Math.floor(rs.length / 2);
      const bgR = rs[mid] ?? 255;
      const bgG = gs[mid] ?? 255;
      const bgB = bs[mid] ?? 255;

      let minX = sw;
      let maxX = -1;
      let minY = sh;
      let maxY = -1;
      for (let y = 0; y < sh; y += 1) {
        const row = y * sw;
        for (let x = 0; x < sw; x += 1) {
          const o = (row + x) * 4;
          const dist =
            Math.abs(data[o] - bgR) + Math.abs(data[o + 1] - bgG) + Math.abs(data[o + 2] - bgB);
          if (dist > 28) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX > minX && maxY > minY) {
        const candX = (sx0 + minX) / scaleX;
        const candY = (sy0 + minY) / scaleY;
        const candW = (maxX - minX + 1) / scaleX;
        const candH = (maxY - minY + 1) / scaleY;
        // Sanity check: keep tightened box if it's a plausible subset/adjustment of Vision's box
        if (candW >= span.width * 0.4 && candH >= span.height * 0.35) {
          inkX = Math.max(0, candX);
          inkY = Math.max(0, candY);
          inkW = Math.max(4, Math.min(visualWidth - inkX, candW));
          inkH = Math.max(4, Math.min(visualHeight - inkY, candH));
        }
      }
    }

    // Character-anatomy vertical proportions for accurate fontSize & baselineOffset
    const txt = span.text;
    const hasTallMath = /[|()[\]{}∫∑∏√]/.test(txt);
    const hasSubscript = /[₀-₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ]/u.test(txt);
    const hasCapOrAsc =
      /[A-ZÀ-ÖØ-ÞĞİÜÖÇŞbdfhijklt0-9∀∃∑∏∫√∂∇ΔΣΩ/!#%&?]/u.test(txt);
    const hasDescender = /[gjpqyçğş,;()[\]{}|]/u.test(txt);

    const topRatio = hasTallMath ? 0.76 : hasCapOrAsc ? 0.72 : 0.53;
    const botRatio = hasSubscript ? 0.28 : hasDescender ? 0.22 : 0.03;
    const totalRatio = topRatio + botRatio;

    const visualFont = classifyVisualFontFromCanvas(
      canvas,
      { x: inkX, y: inkY, width: inkW, height: inkH },
      txt,
      { scaleX, scaleY },
    );

    const sizeFromHeight = inkH / totalRatio;
    let calibratedSize = sizeFromHeight;
    if (txt.length >= 4) {
      const measuredAtHeightSize = measureCssTextWidth(
        txt,
        sizeFromHeight,
        visualFont.fontFamily,
        visualFont.bold,
        visualFont.italic,
      );
      if (measuredAtHeightSize > 0) {
        const widthRatio = inkW / measuredAtHeightSize;
        if (widthRatio < 0.96) {
          calibratedSize = sizeFromHeight * Math.max(0.72, widthRatio);
        } else if (widthRatio > 1.04 && widthRatio < 1.2) {
          calibratedSize = sizeFromHeight * Math.min(1.12, (1 + widthRatio) / 2);
        }
      }
    }

    const fontSize = Math.max(6, Math.round(calibratedSize * 10) / 10);
    const baselineOffset = Math.round(inkH * (topRatio / totalRatio) * 10) / 10;

    const p1 = uiPointToPdfPoint(inkX, inkY, cropBox, rotation);
    const p2 = uiPointToPdfPoint(inkX + inkW, inkY, cropBox, rotation);
    const p3 = uiPointToPdfPoint(inkX + inkW, inkY + inkH, cropBox, rotation);
    const p4 = uiPointToPdfPoint(inkX, inkY + inkH, cropBox, rotation);

    return {
      ...span,
      x: inkX,
      y: inkY,
      width: inkW,
      height: inkH,
      fontSize,
      baselineOffset,
      fontFamily: visualFont.fontFamily,
      matchedFontId: visualFont.fontFamily,
      fontMatchExact: false,
      bold: visualFont.bold,
      italic: visualFont.italic,
      pdfRect: {
        x: Math.min(p1.x, p2.x, p3.x, p4.x),
        y: Math.min(p1.y, p2.y, p3.y, p4.y),
        width: Math.max(4, Math.max(p1.x, p2.x, p3.x, p4.x) - Math.min(p1.x, p2.x, p3.x, p4.x)),
        height: Math.max(4, Math.max(p1.y, p2.y, p3.y, p4.y) - Math.min(p1.y, p2.y, p3.y, p4.y)),
      },
    };
  });
  for (const span of refined) {
    span.align = detectSpanTextAlignment(span, refined, visualWidth);
  }
  return refined;
}

/**
 * Runs full 60-font pixel-level visual font, style, exact size, baseline, and
 * small-caps casing calibration on OCR spans using the high-resolution OCR
 * canvas so clicking any span is instant and zoom-independent.
 */
export async function refineOcrSpansVisualFontsAsync(
  spans: ReadonlyArray<TextSpanBox>,
  canvas: HTMLCanvasElement,
  visualWidth: number,
  visualHeight: number,
): Promise<TextSpanBox[]> {
  if (spans.length === 0 || canvas.width <= 0 || canvas.height <= 0) {
    return [...spans];
  }
  await ensureAllCatalogFontsLoaded();
  const scale = {
    scaleX: canvas.width / Math.max(1, visualWidth),
    scaleY: canvas.height / Math.max(1, visualHeight),
  };
  const out: TextSpanBox[] = [];
  for (const span of spans) {
    try {
      const visual = await matchVisualFontFromCanvasAsync(
        canvas,
        { x: span.x, y: span.y, width: span.width, height: span.height },
        span.text,
        scale,
        span.textRotation,
      );
      out.push({
        ...span,
        text: visual.calibratedText ?? span.text,
        fontFamily: visual.fontFamily,
        matchedFontId: visual.fontFamily,
        fontMatchExact: true,
        bold: visual.bold,
        italic: visual.italic,
        fontSize: visual.calibratedFontSize ?? span.fontSize,
        baselineOffset: visual.calibratedBaselineOffset ?? span.baselineOffset,
      });
    } catch {
      out.push(span);
    }
  }
  return out;
}

/**
 * Merges OCR spans into existing native PDF spans while dropping any OCR span
 * that significantly overlaps (>30% of the smaller box area) a native PDF span.
 */
export function mergeNonOverlappingOcrSpans(
  nativeSpans: ReadonlyArray<TextSpanBox>,
  ocrSpans: ReadonlyArray<TextSpanBox>,
): TextSpanBox[] {
  if (nativeSpans.length === 0) return [...ocrSpans];
  if (ocrSpans.length === 0) return [...nativeSpans];

  const nonOverlapping = ocrSpans.filter((ocr) => {
    const ocrArea = Math.max(1, ocr.width * ocr.height);
    for (const nat of nativeSpans) {
      const ix1 = Math.max(ocr.x, nat.x);
      const iy1 = Math.max(ocr.y, nat.y);
      const ix2 = Math.min(ocr.x + ocr.width, nat.x + nat.width);
      const iy2 = Math.min(ocr.y + ocr.height, nat.y + nat.height);
      if (ix2 <= ix1 || iy2 <= iy1) continue;
      const interArea = (ix2 - ix1) * (iy2 - iy1);
      const minArea = Math.min(ocrArea, Math.max(1, nat.width * nat.height));
      if (interArea / minArea > 0.3) {
        return false;
      }
    }
    return true;
  });

  return [...nativeSpans, ...nonOverlapping];
}

/**
 * Computes a safe canvas backing-store pixel size capped within WebKit/Safari
 * GPU memory limits so zooming into large-dimension PDFs never renders blank.
 */
export function computeSafeCanvasSize(
  cssWidth: number,
  cssHeight: number,
  dpr: number,
  maxPixels = 12_000_000,
  maxDim = 8192,
): { width: number; height: number; scaleX: number; scaleY: number } {
  const safeCssW = Math.max(1, cssWidth);
  const safeCssH = Math.max(1, cssHeight);
  const safeDpr = Math.max(0.5, dpr);

  let rawW = safeCssW * safeDpr;
  let rawH = safeCssH * safeDpr;

  const longest = Math.max(rawW, rawH);
  if (longest > maxDim) {
    const dimRatio = maxDim / longest;
    rawW *= dimRatio;
    rawH *= dimRatio;
  }

  const totalPixels = rawW * rawH;
  if (totalPixels > maxPixels) {
    const areaRatio = Math.sqrt(maxPixels / totalPixels);
    rawW *= areaRatio;
    rawH *= areaRatio;
  }

  const width = Math.max(1, Math.floor(rawW));
  const height = Math.max(1, Math.floor(rawH));
  return {
    width,
    height,
    scaleX: width / safeCssW,
    scaleY: height / safeCssH,
  };
}

export type CanvasPixelScale = number | { scaleX: number; scaleY: number };

function resolvePixelScale(scale: CanvasPixelScale): { scaleX: number; scaleY: number } {
  if (typeof scale === 'number') {
    return { scaleX: scale, scaleY: scale };
  }
  return scale;
}

/**
 * Samples pixels immediately around a text span on the rendered PDF canvas to
 * determine the local background color for clean Smart Text Edit whiteout.
 */
export function sampleCanvasBackgroundColor(
  canvas: HTMLCanvasElement,
  rectInSpace: { x: number; y: number; width: number; height: number },
  pixelScale: CanvasPixelScale,
): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return '#ffffff';

  const { scaleX, scaleY } = resolvePixelScale(pixelScale);
  const padX = Math.max(2, Math.round(3 * scaleX));
  const padY = Math.max(2, Math.round(3 * scaleY));
  const x0 = Math.max(0, Math.round(rectInSpace.x * scaleX));
  const y0 = Math.max(0, Math.round(rectInSpace.y * scaleY));
  const x1 = Math.min(
    canvas.width - 1,
    Math.round((rectInSpace.x + rectInSpace.width) * scaleX),
  );
  const y1 = Math.min(
    canvas.height - 1,
    Math.round((rectInSpace.y + rectInSpace.height) * scaleY),
  );

  const sampleCoords: Array<[number, number]> = [];
  const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 4));

  const topY = Math.max(0, y0 - padY);
  const botY = Math.min(canvas.height - 1, y1 + padY);
  for (let x = x0; x <= x1; x += stepX) {
    sampleCoords.push([x, topY], [x, botY]);
  }
  const leftX = Math.max(0, x0 - padX);
  const rightX = Math.min(canvas.width - 1, x1 + padX);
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

/**
 * Samples pixels inside a detected text span on the rendered PDF canvas to
 * determine the dominant ink color relative to the background color.
 */
export function sampleCanvasTextColor(
  canvas: HTMLCanvasElement,
  rectInSpace: { x: number; y: number; width: number; height: number },
  bgHex: string,
  pixelScale: CanvasPixelScale,
): string {
  const bgClean = bgHex.replace('#', '');
  const parsedR = parseInt(bgClean.slice(0, 2), 16);
  const parsedG = parseInt(bgClean.slice(2, 4), 16);
  const parsedB = parseInt(bgClean.slice(4, 6), 16);
  const bgR = Number.isNaN(parsedR) ? 255 : parsedR;
  const bgG = Number.isNaN(parsedG) ? 255 : parsedG;
  const bgB = Number.isNaN(parsedB) ? 255 : parsedB;
  const fallbackInk =
    0.299 * bgR + 0.587 * bgG + 0.114 * bgB < 128 ? '#ffffff' : '#111827';

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return fallbackInk;

  const { scaleX, scaleY } = resolvePixelScale(pixelScale);
  const x0 = Math.max(0, Math.round(rectInSpace.x * scaleX));
  const y0 = Math.max(0, Math.round(rectInSpace.y * scaleY));
  const x1 = Math.min(
    canvas.width - 1,
    Math.round((rectInSpace.x + rectInSpace.width) * scaleX),
  );
  const y1 = Math.min(
    canvas.height - 1,
    Math.round((rectInSpace.y + rectInSpace.height) * scaleY),
  );
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return fallbackInk;

  const data = ctx.getImageData(x0, y0, w, h).data;
  const step = Math.max(1, Math.floor((w * h) / 400));
  const candidates: Array<{ dist: number; r: number; g: number; b: number }> = [];

  for (let idx = 0; idx < w * h; idx += step) {
    const off = idx * 4;
    if (data[off + 3] < 120) continue;
    const r = data[off];
    const g = data[off + 1];
    const b = data[off + 2];
    const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
    if (dist > 60) {
      candidates.push({ dist, r, g, b });
    }
  }

  if (candidates.length === 0) return fallbackInk;
  candidates.sort((a, b) => b.dist - a.dist);
  const top = candidates.slice(0, Math.max(1, Math.ceil(candidates.length * 0.35)));
  const median = (arr: number[]) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(median(top.map((c) => c.r)))}${toHex(median(top.map((c) => c.g)))}${toHex(median(top.map((c) => c.b)))}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;

/**
 * Measures rendered text width using the matched CSS Noto font family.
 * Falls back to a conservative character-width estimate in non-DOM environments.
 */
export function measureCssTextWidth(
  text: string,
  fontSize: number,
  fontFamily: FontFamily = 'sans',
  bold = false,
  italic = false,
): number {
  if (!text) return 0;
  if (typeof document !== 'undefined') {
    if (!measureCtx) {
      const c = document.createElement('canvas');
      measureCtx = c.getContext('2d');
    }
    if (measureCtx) {
      const fam = getCssFontFamily(fontFamily);
      measureCtx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${fontSize}px ${fam}`;
      return measureCtx.measureText(text).width;
    }
  }
  return text.length * fontSize * 0.56;
}

/**
 * Measures exact CSS font vertical metrics (`fontBoundingBoxAscent` & `Descent`)
 * and returns a safe `lineHeightRatio` (>= natural line box so WebKit `<textarea>`
 * and `<div>` never diverge via negative half-leading) plus the exact distance
 * from box top to the first line's typographic baseline (`cssBaselineFromTop`).
 */
export function measureCssFontVerticalMetrics(
  fontFamily: FontFamily = 'noto-sans',
  fontSize = 14,
  bold = false,
  italic = false,
): {
  ascent: number;
  descent: number;
  lineHeightRatio: number;
  cssBaselineFromTop: number;
} {
  let ascent = fontSize * 0.94;
  let descent = fontSize * 0.26;

  if (typeof document !== 'undefined') {
    if (!measureCtx) {
      const c = document.createElement('canvas');
      measureCtx = c.getContext('2d');
    }
    if (measureCtx) {
      const fam = getCssFontFamily(fontFamily);
      measureCtx.font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${fontSize}px ${fam}`;
      const m = measureCtx.measureText('Hg');
      if (
        typeof m.fontBoundingBoxAscent === 'number' &&
        m.fontBoundingBoxAscent > 0 &&
        typeof m.fontBoundingBoxDescent === 'number' &&
        m.fontBoundingBoxDescent >= 0
      ) {
        ascent = m.fontBoundingBoxAscent;
        descent = m.fontBoundingBoxDescent;
      }
    }
  }

  const naturalRatio = (ascent + descent) / Math.max(1, fontSize);
  const lineHeightRatio = Math.max(1.36, Math.ceil((naturalRatio + 0.04) * 100) / 100);
  const halfLeading = (lineHeightRatio * fontSize - (ascent + descent)) / 2;
  const cssBaselineFromTop = Math.round((ascent + halfLeading) * 100) / 100;

  return { ascent, descent, lineHeightRatio, cssBaselineFromTop };
}

/**
 * Calibrates inline font size so that wider bundled font metrics (e.g. Noto Serif
 * vs PDF Times New Roman) still fit the original PDF span width without clipping
 * or colliding with neighboring elements.
 */
export function calibrateInlineFontSize(
  text: string,
  originalFontSize: number,
  targetWidth: number,
  fontFamily: FontFamily = 'sans',
  bold = false,
  italic = false,
): number {
  if (!text || targetWidth <= 0) {
    return Math.max(6, Math.round(originalFontSize * 20) / 20);
  }
  const measured = measureCssTextWidth(text, originalFontSize, fontFamily, bold, italic);
  if (measured <= 0 || measured <= targetWidth * 1.005) {
    return Math.max(6, Math.round(originalFontSize * 20) / 20);
  }
  const ratio = targetWidth / measured;
  const scaled = originalFontSize * ratio;
  const minAllowed = Math.max(6, originalFontSize * 0.72);
  return Math.round(Math.max(minAllowed, scaled) * 20) / 20;
}
