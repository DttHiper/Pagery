import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, degrees, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import notoRegularUrl from '../assets/fonts/NotoSans-Regular.ttf?url';
import notoBoldUrl from '../assets/fonts/NotoSans-Bold.ttf?url';
import type {
  Annotation,
  DrawAnnotation,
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

export interface FontBytePair {
  regular: Uint8Array;
  bold: Uint8Array;
}

let cachedFontsPromise: Promise<FontBytePair> | null = null;

async function loadBundledFonts(): Promise<FontBytePair> {
  if (!cachedFontsPromise) {
    cachedFontsPromise = (async () => {
      const [regRes, boldRes] = await Promise.all([
        fetch(notoRegularUrl),
        fetch(notoBoldUrl),
      ]);
      if (!regRes.ok || !boldRes.ok) {
        throw new Error('Failed to load bundled local NotoSans fonts');
      }
      const [regBuf, boldBuf] = await Promise.all([
        regRes.arrayBuffer(),
        boldRes.arrayBuffer(),
      ]);
      return {
        regular: new Uint8Array(regBuf),
        bold: new Uint8Array(boldBuf),
      };
    })();
  }
  return cachedFontsPromise;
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
  regularFont: PDFFont,
  boldFont: PDFFont,
) {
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

  const font = ann.bold ? boldFont : regularFont;
  const textRot = ann.textRotation ?? 0;
  const isVertical = textRot === 90 || textRot === 270;
  const boxLocalW = isVertical ? ann.height : ann.width;
  const paddingX = 3;
  const paddingY = 2;
  const lineHeight = ann.fontSize * 1.25;
  const lines = wrapTextLines(
    ann.text,
    font,
    ann.fontSize,
    Math.max(12, boxLocalW - paddingX * 2),
  );
  const textColor = hexToRgb(ann.color);

  lines.forEach((line, idx) => {
    if (!line) return;
    const lv = paddingY + ann.fontSize * 0.88 + idx * lineHeight;
    const lineWidth = font.widthOfTextAtSize(line, ann.fontSize);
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
    page.drawText(line, {
      x: pos.x,
      y: pos.y,
      size: ann.fontSize,
      font,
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
}

export async function exportDocumentToPdf({
  sources,
  pages,
  annotationsByPage,
  fontBytes,
}: ExportPdfOptions): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();
  outDoc.registerFontkit(fontkit);

  const fonts = fontBytes ?? (await loadBundledFonts());
  const regularFont = await outDoc.embedFont(fonts.regular, { subset: true });
  const boldFont = await outDoc.embedFont(fonts.bold, { subset: true });

  const loadedSources = new Map<string, PDFDocument>();
  for (const pageEntry of pages) {
    if (!loadedSources.has(pageEntry.sourceId)) {
      const src = sources[pageEntry.sourceId];
      if (!src) {
        throw new Error(`Missing source document ${pageEntry.sourceId}`);
      }
      loadedSources.set(
        pageEntry.sourceId,
        await PDFDocument.load(src.bytes, { ignoreEncryption: false }),
      );
    }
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
            regularFont,
            boldFont,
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
