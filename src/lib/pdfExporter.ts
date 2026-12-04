import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import notoSansRegularUrl from '../assets/fonts/NotoSans-Regular.ttf?url';
import notoSansBoldUrl from '../assets/fonts/NotoSans-Bold.ttf?url';
import notoSansItalicUrl from '../assets/fonts/NotoSans-Italic.ttf?url';
import notoSansBoldItalicUrl from '../assets/fonts/NotoSans-BoldItalic.ttf?url';
import notoSerifRegularUrl from '../assets/fonts/NotoSerif-Regular.ttf?url';
import notoSerifBoldUrl from '../assets/fonts/NotoSerif-Bold.ttf?url';
import notoSerifItalicUrl from '../assets/fonts/NotoSerif-Italic.ttf?url';
import notoSerifBoldItalicUrl from '../assets/fonts/NotoSerif-BoldItalic.ttf?url';
import notoMonoRegularUrl from '../assets/fonts/NotoSansMono-Regular.ttf?url';
import notoMonoBoldUrl from '../assets/fonts/NotoSansMono-Bold.ttf?url';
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

const FONT_URLS: Record<FontVariantKey, string> = {
  'sans-regular': notoSansRegularUrl,
  'sans-bold': notoSansBoldUrl,
  'sans-italic': notoSansItalicUrl,
  'sans-bold-italic': notoSansBoldItalicUrl,
  'serif-regular': notoSerifRegularUrl,
  'serif-bold': notoSerifBoldUrl,
  'serif-italic': notoSerifItalicUrl,
  'serif-bold-italic': notoSerifBoldItalicUrl,
  'mono-regular': notoMonoRegularUrl,
  'mono-bold': notoMonoBoldUrl,
};

const cachedVariantBytes = new Map<FontVariantKey, Promise<Uint8Array>>();

async function loadFontVariantBytes(key: FontVariantKey): Promise<Uint8Array> {
  let promise = cachedVariantBytes.get(key);
  if (!promise) {
    promise = (async () => {
      const res = await fetch(FONT_URLS[key]);
      if (!res.ok) {
        throw new Error(`Failed to load bundled local font ${key}`);
      }
      return new Uint8Array(await res.arrayBuffer());
    })();
    cachedVariantBytes.set(key, promise);
  }
  return promise;
}

export function resolveFontVariantKey(
  family: FontFamily = 'sans',
  bold = false,
  italic = false,
): FontVariantKey {
  if (family === 'mono') {
    return bold ? 'mono-bold' : 'mono-regular';
  }
  const prefix = family === 'serif' ? 'serif' : 'sans';
  if (bold && italic) return `${prefix}-bold-italic`;
  if (bold) return `${prefix}-bold`;
  if (italic) return `${prefix}-italic`;
  return `${prefix}-regular`;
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
  font: PDFFont,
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
      const w = font.widthOfTextAtSize(candidate, fontSize);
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
  embeddedFonts: Map<FontVariantKey, PDFFont>,
  strippedIds: Set<string>,
) {
  if (ann.originalSpan) {
    // Only draw a tight fallback mask over the exact original glyph rect if the
    // Rust content-stream stripper could not remove the operator natively.
    if (!strippedIds.has(ann.id)) {
      const vr = ann.originalSpan.visualRect;
      const pad = 0.5;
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

  const variantKey = resolveFontVariantKey(
    ann.fontFamily ?? 'sans',
    ann.bold,
    ann.italic ?? false,
  );
  const fallbackKey = ann.bold ? 'sans-bold' : 'sans-regular';
  const font =
    embeddedFonts.get(variantKey) ??
    embeddedFonts.get(fallbackKey) ??
    embeddedFonts.values().next().value;
  if (!font) return;

  const textRot = ann.textRotation ?? 0;
  const isVertical = textRot === 90 || textRot === 270;
  const boxLocalW = isVertical ? ann.height : ann.width;
  const paddingX = ann.originalSpan ? 0 : 3;
  const paddingY = ann.originalSpan ? 0 : 2;
  const lineHeight = ann.fontSize * (ann.originalSpan ? 1.12 : 1.25);
  const lines =
    ann.originalSpan && !ann.text.includes('\n')
      ? [ann.text]
      : wrapTextLines(
          ann.text,
          font,
          ann.fontSize,
          Math.max(12, boxLocalW - paddingX * 2),
        );
  const textColor = hexToRgb(ann.color);
  const safeFallbackFont =
    embeddedFonts.get(ann.bold ? 'sans-bold' : 'sans-regular') ?? font;

  lines.forEach((line, idx) => {
    if (!line) return;
    let drawFont = font;
    let safeLine = line;
    try {
      drawFont.encodeText(safeLine);
    } catch {
      drawFont = safeFallbackFont;
      try {
        drawFont.encodeText(safeLine);
      } catch {
        safeLine = Array.from(safeLine)
          .filter((ch) => {
            try {
              drawFont.encodeText(ch);
              return true;
            } catch {
              return false;
            }
          })
          .join('');
      }
    }
    if (!safeLine) return;

    const lv = paddingY + ann.fontSize * 0.88 + idx * lineHeight;
    const lineWidth = drawFont.widthOfTextAtSize(safeLine, ann.fontSize);
    let lu = paddingX;
    if (ann.align === 'center') {
      lu = Math.max(paddingX, (boxLocalW - lineWidth) / 2);
    } else if (ann.align === 'right') {
      lu = Math.max(paddingX, boxLocalW - paddingX - lineWidth);
    }
    const pos = uiRotatedTextBaselineToPdf(
      lu,
      lv,
      { x: ann.x, y: ann.y, width: ann.width, height: ann.height },
      textRot,
      cropBox,
      rotation,
    );
    page.drawText(safeLine, {
      x: pos.x,
      y: pos.y,
      size: ann.fontSize,
      font: drawFont,
      color: textColor,
      rotate: degrees(pos.rotateDegrees),
    });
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

  // Collect only the font variants actually used by text annotations
  const neededVariants = new Set<FontVariantKey>();
  for (const pageEntry of pages) {
    const anns = annotationsByPage[pageEntry.id] ?? [];
    for (const ann of anns) {
      if (ann.type === 'text' && ann.text.trim() !== '') {
        neededVariants.add(
          resolveFontVariantKey(
            ann.fontFamily ?? 'sans',
            ann.bold,
            ann.italic ?? false,
          ),
        );
        neededVariants.add(ann.bold ? 'sans-bold' : 'sans-regular');
      }
    }
  }

  const embeddedFonts = new Map<FontVariantKey, PDFFont>();
  for (const key of neededVariants) {
    let bytes: Uint8Array | undefined;
    if (fontBytes) {
      bytes =
        fontBytes.variants?.[key] ??
        (key.includes('bold') ? fontBytes.bold : fontBytes.regular);
    } else {
      bytes = await loadFontVariantBytes(key);
    }
    embeddedFonts.set(key, await outDoc.embedFont(bytes, { subset: true }));
  }

  // Strip original PDF text operators natively via Rust content-stream editor
  const targetsBySource = new Map<string, TextStripTarget[]>();
  for (const pageEntry of pages) {
    const anns = annotationsByPage[pageEntry.id] ?? [];
    for (const ann of anns) {
      if (ann.type === 'text' && ann.originalSpan) {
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
  // Map quality (0.3..0.95) to 96..180 DPI (72pt = 1 inch)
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
