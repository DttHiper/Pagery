import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type {
  Annotation,
  DrawAnnotation,
  FontFamily,
  LineLikeAnnotation,
  PageEntry,
  PdfBox,
  PdfSource,
  RectLikeAnnotation,
  Rotation,
  SignatureAnnotation,
  TextAnnotation,
} from '../types/pdf';
import {
  loadFontBytes,
  normalizeFontId,
  resolveFontDefinition,
  resolveFontRelativeFile,
} from './fontCatalog';
import {
  getVisualPageSize,
  normalizeRotation,
  uiPointToPdfPoint,
  uiRectToPdfRect,
  uiRotatedTextBaselineToPdf,
} from './pdfCoordinates';
import { stripPdfTextRegions, type TextStripTarget } from './platform';

export type FontVariantKey =
  | 'sans-regular'
  | 'sans-bold'
  | 'sans-italic'
  | 'sans-bold-italic'
  | 'serif-regular'
  | 'serif-bold'
  | 'serif-italic'
  | 'serif-bold-italic'
  | 'mono-regular'
  | 'mono-bold';

export interface FontBytePair {
  regular: Uint8Array;
  bold: Uint8Array;
  variants?: Partial<Record<FontVariantKey, Uint8Array>>;
}

interface EmbeddedFontEntry {
  pdfFont: PDFFont;
  hasGlyph: (codePoint: number) => boolean;
}

export function resolveFontVariantKey(
  family: FontFamily = 'noto-sans',
  bold = false,
  italic = false,
): FontVariantKey {
  const def = resolveFontDefinition(family);
  if (def.category === 'mono') {
    return bold ? 'mono-bold' : 'mono-regular';
  }
  const prefix = def.category === 'serif' || def.category === 'math' ? 'serif' : 'sans';
  if (bold && italic) return `${prefix}-bold-italic`;
  if (bold) return `${prefix}-bold`;
  if (italic) return `${prefix}-italic`;
  return `${prefix}-regular`;
}

function createGlyphChecker(bytes: Uint8Array): (cp: number) => boolean {
  try {
    const fk = fontkit.create(bytes as unknown as Buffer);
    if (fk && typeof fk.hasGlyphForCodePoint === 'function') {
      return (cp: number) => {
        try {
          return Boolean(fk.hasGlyphForCodePoint(cp));
        } catch {
          return false;
        }
      };
    }
  } catch {
    // ignore
  }
  return () => true;
}

interface TextRun {
  text: string;
  font: PDFFont;
}

/**
 * Splits a text line into contiguous runs where each Unicode codepoint is
 * rendered with the first embedded font that actually contains its glyph
 * (Primary -> Preferred Math -> Secondary Math -> Noto Sans), eliminating
 * `.notdef` tofu boxes on mathematical symbols, Greek letters, and subscripts.
 */
function segmentLineByFontCoverage(
  line: string,
  primary: EmbeddedFontEntry,
  fallbacks: ReadonlyArray<EmbeddedFontEntry>,
): TextRun[] {
  const runs: TextRun[] = [];
  const allEntries = [primary, ...fallbacks];

  for (const ch of Array.from(line)) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;

    let chosen: EmbeddedFontEntry | null = null;
    for (const entry of allEntries) {
      if (entry.hasGlyph(cp)) {
        chosen = entry;
        break;
      }
    }
    if (!chosen) {
      // Last-resort encode check
      for (const entry of allEntries) {
        try {
          entry.pdfFont.encodeText(ch);
          chosen = entry;
          break;
        } catch {
          // continue
        }
      }
    }
    if (!chosen) continue;

    const prev = runs[runs.length - 1];
    if (prev && prev.font === chosen.pdfFont) {
      prev.text += ch;
    } else {
      runs.push({ text: ch, font: chosen.pdfFont });
    }
  }

  return runs;
}

function measureRunsWidth(runs: ReadonlyArray<TextRun>, fontSize: number): number {
  let total = 0;
  for (const r of runs) {
    try {
      total += r.font.widthOfTextAtSize(r.text, fontSize);
    } catch {
      total += r.text.length * fontSize * 0.55;
    }
  }
  return total;
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return rgb(0, 0, 0);
  return rgb(
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  );
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function wrapTextLines(
  text: string,
  primary: EmbeddedFontEntry,
  fallbacks: ReadonlyArray<EmbeddedFontEntry>,
  fontSize: number,
  maxWidth: number,
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];
  const safeMaxWidth = Math.max(20, maxWidth);

  for (const para of paragraphs) {
    if (para === '') {
      lines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const token of words) {
      const candidate = current + token;
      const w = measureRunsWidth(
        segmentLineByFontCoverage(candidate, primary, fallbacks),
        fontSize,
      );
      if (w > safeMaxWidth && current.trim() !== '') {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current !== '') {
      lines.push(current.trimEnd());
    }
  }
  return lines;
}

function getEffectiveBox(page: PDFPage): PdfBox {
  const media = page.getMediaBox();
  const crop = page.getCropBox() ?? media;
  const x1 = Math.max(media.x, crop.x);
  const y1 = Math.max(media.y, crop.y);
  const x2 = Math.min(media.x + media.width, crop.x + crop.width);
  const y2 = Math.min(media.y + media.height, crop.y + crop.height);
  if (x2 > x1 && y2 > y1) {
    return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  }
  return {
    x: media.x,
    y: media.y,
    width: Math.max(1, media.width),
    height: Math.max(1, media.height),
  };
}

function drawRectLike(
  page: PDFPage,
  ann: RectLikeAnnotation,
  cropBox: PdfBox,
  rotation: Rotation,
) {
  const mapped = uiRectToPdfRect(
    { x: ann.x, y: ann.y, width: ann.width, height: ann.height },
    cropBox,
    rotation,
  );

  const hasFill = ann.fillColor !== 'transparent' && ann.fillColor !== '';
  const hasStroke = ann.strokeWidth > 0 && ann.strokeColor !== 'transparent';

  page.drawRectangle({
    x: mapped.x,
    y: mapped.y,
    width: mapped.width,
    height: mapped.height,
    rotate: degrees(mapped.rotateDegrees),
    color: hasFill ? hexToRgb(ann.fillColor) : undefined,
    opacity: hasFill ? ann.opacity : undefined,
    borderColor: hasStroke ? hexToRgb(ann.strokeColor) : undefined,
    borderWidth: hasStroke ? ann.strokeWidth : 0,
    borderOpacity: hasStroke ? ann.opacity : undefined,
  });
}

function drawLineLike(
  page: PDFPage,
  ann: LineLikeAnnotation,
  cropBox: PdfBox,
  rotation: Rotation,
) {
  const start = uiPointToPdfPoint(ann.x1, ann.y1, cropBox, rotation);
  const end = uiPointToPdfPoint(ann.x2, ann.y2, cropBox, rotation);
  const color = hexToRgb(ann.color);

  page.drawLine({
    start,
    end,
    thickness: ann.strokeWidth,
    color,
    opacity: ann.opacity,
  });

  if (ann.type === 'arrow') {
    const dx = ann.x2 - ann.x1;
    const dy = ann.y2 - ann.y1;
    const len = Math.hypot(dx, dy);
    if (len > 2) {
      const angle = Math.atan2(dy, dx);
      const headLen = Math.min(len * 0.45, Math.max(8, ann.strokeWidth * 4.5));
      const spread = Math.PI / 6.5;
      const w1 = uiPointToPdfPoint(
        ann.x2 - headLen * Math.cos(angle - spread),
        ann.y2 - headLen * Math.sin(angle - spread),
        cropBox,
        rotation,
      );
      const w2 = uiPointToPdfPoint(
        ann.x2 - headLen * Math.cos(angle + spread),
        ann.y2 - headLen * Math.sin(angle + spread),
        cropBox,
        rotation,
      );
      page.drawLine({
        start: end,
        end: w1,
        thickness: ann.strokeWidth,
        color,
        opacity: ann.opacity,
      });
      page.drawLine({
        start: end,
        end: w2,
        thickness: ann.strokeWidth,
        color,
        opacity: ann.opacity,
      });
    }
  }
}

function drawFreehand(
  page: PDFPage,
  ann: DrawAnnotation,
  cropBox: PdfBox,
  rotation: Rotation,
) {
  if (ann.points.length < 2) return;
  const color = hexToRgb(ann.color);
  for (let i = 1; i < ann.points.length; i += 1) {
    const p1 = uiPointToPdfPoint(
      ann.points[i - 1].x,
      ann.points[i - 1].y,
      cropBox,
      rotation,
    );
    const p2 = uiPointToPdfPoint(
      ann.points[i].x,
      ann.points[i].y,
      cropBox,
      rotation,
    );
    page.drawLine({
      start: p1,
      end: p2,
      thickness: ann.strokeWidth,
      color,
      opacity: ann.opacity,
    });
  }
}

function drawTextAnnotation(
  page: PDFPage,
  ann: TextAnnotation,
  cropBox: PdfBox,
  rotation: Rotation,
  embeddedFonts: Map<string, EmbeddedFontEntry>,
  strippedIds: Set<string>,
) {
  if (ann.originalSpan) {
    if (!strippedIds.has(ann.id)) {
      const vr = ann.originalSpan.visualRect;
      const pad =
        ann.originalSpan.source === 'ocr'
          ? Math.max(2.0, ann.fontSize * 0.1)
          : 0.6;
      const maskMapped = uiRectToPdfRect(
        {
          x: vr.x - pad,
          y: vr.y - pad,
          width: vr.width + pad * 2,
          height: vr.height + pad * 2,
        },
        cropBox,
        rotation,
      );
      page.drawRectangle({
        x: maskMapped.x,
        y: maskMapped.y,
        width: maskMapped.width,
        height: maskMapped.height,
        rotate: degrees(maskMapped.rotateDegrees),
        color: hexToRgb(ann.originalSpan.maskColor),
        opacity: 1,
      });
    }
  }

  if (ann.backgroundColor && ann.backgroundColor !== 'transparent') {
    const bgRect = uiRectToPdfRect(
      { x: ann.x, y: ann.y, width: ann.width, height: ann.height },
      cropBox,
      rotation,
    );
    page.drawRectangle({
      x: bgRect.x,
      y: bgRect.y,
      width: bgRect.width,
      height: bgRect.height,
      rotate: degrees(bgRect.rotateDegrees),
      color: hexToRgb(ann.backgroundColor),
      opacity: 1,
    });
  }

  if (ann.text.trim() === '') return;

  const family = ann.fontFamily ?? 'noto-sans';
  const def = resolveFontDefinition(family);
  const primaryRel = resolveFontRelativeFile(family, ann.bold, ann.italic ?? false);
  const notoFallbackRel = resolveFontRelativeFile('noto-sans', ann.bold, false);
  const notoMathRel = resolveFontRelativeFile('noto-sans-math', false, false);
  const stixMathRel = resolveFontRelativeFile('stix-two-math', false, false);

  const primary =
    embeddedFonts.get(primaryRel) ??
    embeddedFonts.get(notoFallbackRel) ??
    embeddedFonts.values().next().value;
  if (!primary) return;

  const isSerifLike = def.category === 'serif' || def.category === 'math';
  const fallbackKeys = isSerifLike
    ? [stixMathRel, notoMathRel, notoFallbackRel]
    : [notoMathRel, stixMathRel, notoFallbackRel];

  const fallbacks: EmbeddedFontEntry[] = [];
  for (const fk of fallbackKeys) {
    const entry = embeddedFonts.get(fk);
    if (entry && entry !== primary && !fallbacks.includes(entry)) {
      fallbacks.push(entry);
    }
  }

  const textRot = ann.textRotation ?? 0;
  const isVertical = textRot === 90 || textRot === 270;
  const boxLocalW = isVertical ? ann.height : ann.width;
  const paddingX = ann.originalSpan ? 0 : 3;
  const paddingY = ann.originalSpan ? 0 : 2;
  const lineHeight = ann.fontSize * (ann.lineHeight ?? (ann.originalSpan ? 1.38 : 1.25));
  const baselineFromTop = ann.baselineOffset ?? (paddingY + ann.fontSize * 0.88);
  const lines =
    ann.originalSpan && !ann.text.includes('\n')
      ? [ann.text]
      : wrapTextLines(
          ann.text,
          primary,
          fallbacks,
          ann.fontSize,
          Math.max(12, boxLocalW - paddingX * 2),
        );
  const textColor = hexToRgb(ann.color);

  lines.forEach((line, idx) => {
    if (!line) return;
    const runs = segmentLineByFontCoverage(line, primary, fallbacks);
    if (runs.length === 0) return;

    const lv = baselineFromTop + idx * lineHeight;
    const lineWidth = measureRunsWidth(runs, ann.fontSize);
    let lu = paddingX;
    if (ann.align === 'center') {
      lu = Math.max(paddingX, (boxLocalW - lineWidth) / 2);
    } else if (ann.align === 'right') {
      lu = Math.max(paddingX, boxLocalW - paddingX - lineWidth);
    }

    for (const run of runs) {
      const pos = uiRotatedTextBaselineToPdf(
        lu,
        lv,
        { x: ann.x, y: ann.y, width: ann.width, height: ann.height },
        textRot,
        cropBox,
        rotation,
      );
      page.drawText(run.text, {
        x: pos.x,
        y: pos.y,
        size: ann.fontSize,
        font: run.font,
        color: textColor,
        rotate: degrees(pos.rotateDegrees),
      });
      lu += run.font.widthOfTextAtSize(run.text, ann.fontSize);
    }
  });
}

async function drawSignature(
  outDoc: PDFDocument,
  page: PDFPage,
  ann: SignatureAnnotation,
  cropBox: PdfBox,
  rotation: Rotation,
) {
  const bytes = dataUrlToUint8Array(ann.dataUrl);
  const image = await outDoc.embedPng(bytes);
  const mapped = uiRectToPdfRect(
    { x: ann.x, y: ann.y, width: ann.width, height: ann.height },
    cropBox,
    rotation,
  );
  page.drawImage(image, {
    x: mapped.x,
    y: mapped.y,
    width: mapped.width,
    height: mapped.height,
    rotate: degrees(mapped.rotateDegrees),
  });
}

export interface ExportPdfOptions {
  sources: Record<string, PdfSource>;
  pages: PageEntry[];
  annotationsByPage: Record<string, Annotation[]>;
  fontBytes?: FontBytePair;
  stripTextRegions?: (
    pdfBytes: Uint8Array,
    targets: TextStripTarget[],
  ) => Promise<{ bytes: Uint8Array; strippedIds: string[] }>;
}

export async function exportDocumentToPdf({
  sources,
  pages,
  annotationsByPage,
  fontBytes,
  stripTextRegions = stripPdfTextRegions,
}: ExportPdfOptions): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  outDoc.registerFontkit(fontkit);

  // Collect primary fonts used by text annotations
  const neededFontSpecs = new Map<
    string,
    { family: FontFamily; bold: boolean; italic: boolean }
  >();
  const textAnnotations: TextAnnotation[] = [];

  for (const pageEntry of pages) {
    const anns = annotationsByPage[pageEntry.id] ?? [];
    for (const ann of anns) {
      if (ann.type === 'text' && ann.text.trim() !== '') {
        textAnnotations.push(ann);
        const fam = ann.fontFamily ?? 'noto-sans';
        const rel = resolveFontRelativeFile(fam, ann.bold, ann.italic ?? false);
        if (!neededFontSpecs.has(rel)) {
          neededFontSpecs.set(rel, {
            family: fam,
            bold: ann.bold,
            italic: ann.italic ?? false,
          });
        }
        const fbRel = resolveFontRelativeFile('noto-sans', ann.bold, false);
        if (!neededFontSpecs.has(fbRel)) {
          neededFontSpecs.set(fbRel, {
            family: 'noto-sans',
            bold: ann.bold,
            italic: false,
          });
        }
      }
    }
  }

  const embeddedFonts = new Map<string, EmbeddedFontEntry>();

  const embedSpec = async (
    rel: string,
    spec: { family: FontFamily; bold: boolean; italic: boolean },
  ) => {
    if (embeddedFonts.has(rel)) return;
    let bytes: Uint8Array;
    if (fontBytes) {
      const legacyKey = resolveFontVariantKey(spec.family, spec.bold, spec.italic);
      const norm = normalizeFontId(spec.family);
      if (norm === 'noto-sans' || norm === 'noto-serif' || norm === 'noto-sans-mono') {
        bytes =
          fontBytes.variants?.[legacyKey] ??
          (spec.bold ? fontBytes.bold : fontBytes.regular);
      } else {
        bytes = await loadFontBytes(spec.family, spec.bold, spec.italic);
      }
    } else {
      bytes = await loadFontBytes(spec.family, spec.bold, spec.italic);
    }
    const pdfFont = await outDoc.embedFont(bytes, { subset: true });
    embeddedFonts.set(rel, {
      pdfFont,
      hasGlyph: createGlyphChecker(bytes),
    });
  };

  for (const [rel, spec] of neededFontSpecs.entries()) {
    await embedSpec(rel, spec);
  }

  // Lazily embed Noto Sans Math & STIX Two Math only if any text annotation has
  // characters not covered by its primary font
  let needsMathFallback = false;
  for (const ann of textAnnotations) {
    const rel = resolveFontRelativeFile(
      ann.fontFamily ?? 'noto-sans',
      ann.bold,
      ann.italic ?? false,
    );
    const entry = embeddedFonts.get(rel);
    if (!entry) continue;
    for (const ch of Array.from(ann.text)) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && cp > 32 && !entry.hasGlyph(cp)) {
        needsMathFallback = true;
        break;
      }
    }
    if (needsMathFallback) break;
  }

  if (needsMathFallback) {
    const notoMathRel = resolveFontRelativeFile('noto-sans-math', false, false);
    const stixMathRel = resolveFontRelativeFile('stix-two-math', false, false);
    const notoSansRel = resolveFontRelativeFile('noto-sans', false, false);
    for (const [rel, fam] of [
      [notoMathRel, 'noto-sans-math' as FontFamily],
      [stixMathRel, 'stix-two-math' as FontFamily],
      [notoSansRel, 'noto-sans' as FontFamily],
    ] as const) {
      if (!embeddedFonts.has(rel)) {
        try {
          const bytes = await loadFontBytes(fam, false, false);
          const pdfFont = await outDoc.embedFont(bytes, { subset: true });
          embeddedFonts.set(rel, {
            pdfFont,
            hasGlyph: createGlyphChecker(bytes),
          });
        } catch {
          // ignore if unavailable in synthetic test environment
        }
      }
    }
  }

  // Count source page usages so duplicated pages don't strip untouched copies
  const sourcePageUsage = new Map<string, number>();
  for (const pageEntry of pages) {
    const key = `${pageEntry.sourceId}:${pageEntry.sourcePageIndex}`;
    sourcePageUsage.set(key, (sourcePageUsage.get(key) ?? 0) + 1);
  }

  // Strip original PDF text operators natively via Rust content-stream editor
  const targetsBySource = new Map<string, TextStripTarget[]>();
  for (const pageEntry of pages) {
    const usageCount =
      sourcePageUsage.get(`${pageEntry.sourceId}:${pageEntry.sourcePageIndex}`) ?? 1;
    if (usageCount > 1) continue;
    const anns = annotationsByPage[pageEntry.id] ?? [];
    for (const ann of anns) {
      if (
        ann.type === 'text' &&
        ann.originalSpan &&
        ann.originalSpan.rawOrigins.length > 0
      ) {
        const list = targetsBySource.get(pageEntry.sourceId) ?? [];
        list.push({
          id: ann.id,
          pageIndex: pageEntry.sourcePageIndex,
          pdfRect: ann.originalSpan.pdfRect,
          rawOrigins: ann.originalSpan.rawOrigins,
          fontSize: ann.fontSize,
        });
        targetsBySource.set(pageEntry.sourceId, list);
      }
    }
  }

  const strippedIds = new Set<string>();
  const preparedSourceBytes = new Map<string, Uint8Array>();

  for (const pageEntry of pages) {
    if (preparedSourceBytes.has(pageEntry.sourceId)) continue;
    const src = sources[pageEntry.sourceId];
    if (!src) {
      throw new Error(`Missing source document ${pageEntry.sourceId}`);
    }
    const targets = targetsBySource.get(pageEntry.sourceId);
    if (targets && targets.length > 0) {
      try {
        const res = await stripTextRegions(src.bytes, targets);
        preparedSourceBytes.set(pageEntry.sourceId, res.bytes);
        for (const id of res.strippedIds) strippedIds.add(id);
      } catch {
        preparedSourceBytes.set(pageEntry.sourceId, src.bytes);
      }
    } else {
      preparedSourceBytes.set(pageEntry.sourceId, src.bytes);
    }
  }

  const loadedSources = new Map<string, PDFDocument>();
  for (const [sourceId, bytes] of preparedSourceBytes.entries()) {
    loadedSources.set(
      sourceId,
      await PDFDocument.load(bytes, { ignoreEncryption: false }),
    );
  }

  for (const pageEntry of pages) {
    const srcDoc = loadedSources.get(pageEntry.sourceId)!;
    const [copiedPage] = await outDoc.copyPages(srcDoc, [
      pageEntry.sourcePageIndex,
    ]);
    const effectiveRot = normalizeRotation(
      pageEntry.originalRotation + pageEntry.extraRotation,
    );
    copiedPage.setRotation(degrees(effectiveRot));
    outDoc.addPage(copiedPage);

    const cropBox = getEffectiveBox(copiedPage);
    const pageAnnotations = annotationsByPage[pageEntry.id] ?? [];

    for (const ann of pageAnnotations) {
      switch (ann.type) {
        case 'whiteout':
        case 'highlight':
        case 'rect':
          drawRectLike(copiedPage, ann, cropBox, effectiveRot);
          break;
        case 'line':
        case 'arrow':
          drawLineLike(copiedPage, ann, cropBox, effectiveRot);
          break;
        case 'draw':
          drawFreehand(copiedPage, ann, cropBox, effectiveRot);
          break;
        case 'text':
          drawTextAnnotation(
            copiedPage,
            ann,
            cropBox,
            effectiveRot,
            embeddedFonts,
            strippedIds,
          );
          break;
        case 'signature':
          await drawSignature(outDoc, copiedPage, ann, cropBox, effectiveRot);
          break;
      }
    }
  }

  return await outDoc.save();
}

export async function extractPagesToPdf(
  options: ExportPdfOptions,
  selectedPageIds: string[],
): Promise<Uint8Array> {
  const selectedSet = new Set(selectedPageIds);
  const filteredPages = options.pages.filter((p) => selectedSet.has(p.id));
  return exportDocumentToPdf({
    ...options,
    pages: filteredPages,
  });
}

export interface CompressExportOptions {
  pages: PageEntry[];
  quality: number; // 0.3 .. 0.95
  renderPageToJpeg: (
    page: PageEntry,
    dpiScale: number,
    quality: number,
  ) => Promise<Uint8Array>;
  onProgress?: (current: number, total: number) => void;
}

export async function exportCompressedPdf({
  pages,
  quality,
  renderPageToJpeg,
  onProgress,
}: CompressExportOptions): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  const targetDpi = Math.round(96 + ((quality - 0.3) / 0.65) * 84);
  const dpiScale = Math.max(1.2, targetDpi / 72);

  for (let i = 0; i < pages.length; i += 1) {
    const entry = pages[i];
    onProgress?.(i + 1, pages.length);
    const jpegBytes = await renderPageToJpeg(entry, dpiScale, quality);
    const embedded = await outDoc.embedJpg(jpegBytes);
    const effRot = normalizeRotation(entry.originalRotation + entry.extraRotation);
    const visual = getVisualPageSize(entry.cropBox, effRot);
    const newPage = outDoc.addPage([visual.width, visual.height]);
    newPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: visual.width,
      height: visual.height,
    });
  }

  return await outDoc.save();
}
