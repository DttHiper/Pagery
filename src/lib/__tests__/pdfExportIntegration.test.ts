import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { exportDocumentToPdf, extractPagesToPdf } from '../pdfExporter';
import { buildSmartTextSpans, type RawTextContentItem } from '../pdfViewer';
import { normalizeRotation } from '../pdfCoordinates';
import type { Annotation, PageEntry, PdfSource, Rotation } from '../../types/pdf';

const FONTS_DIR = path.resolve(__dirname, '../../assets/fonts');
const REGULAR_FONT = new Uint8Array(
  fs.readFileSync(path.join(FONTS_DIR, 'NotoSans-Regular.ttf')),
);
const BOLD_FONT = new Uint8Array(
  fs.readFileSync(path.join(FONTS_DIR, 'NotoSans-Bold.ttf')),
);
const SERIF_ITALIC_FONT = new Uint8Array(
  fs.readFileSync(path.join(FONTS_DIR, 'NotoSerif-Italic.ttf')),
);
const MONO_BOLD_FONT = new Uint8Array(
  fs.readFileSync(path.join(FONTS_DIR, 'NotoSansMono-Bold.ttf')),
);

// 1x1 valid RGBA PNG base64 for signature embedding tests
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('pdfExporter integration with synthetic PDFs', () => {
  it('exports multi-page, rotated (0/90/180/270) + CropBox PDFs with UTF-8 Turkish text and all annotation types', async () => {
    const srcDoc = await PDFDocument.create();
    const helvetica = await srcDoc.embedFont(StandardFonts.Helvetica);

    const rotations = [0, 90, 180, 270] as const;
    for (const rot of rotations) {
      const p = srcDoc.addPage([600, 800]);
      p.setCropBox(20, 30, 560, 740);
      p.setRotation(degrees(rot));
      p.drawText(`Original Page ${rot}`, { x: 60, y: 700, size: 14, font: helvetica });
    }
    const srcBytes = await srcDoc.save();

    const source: PdfSource = { id: 's1', name: 'synthetic.pdf', bytes: srcBytes };
    const pages: PageEntry[] = rotations.map((rot, idx) => ({
      id: `pg-${idx}`,
      sourceId: 's1',
      sourcePageIndex: idx,
      originalRotation: rot,
      extraRotation: 0,
      cropBox: { x: 20, y: 30, width: 560, height: 740 },
    }));

    const turkishSample = 'Türkçe test: ğ ş ı İ ö ü ç Ğ Ş I İ Ö Ü Ç';
    const annotationsByPage: Record<string, Annotation[]> = {
      'pg-0': [
        {
          id: 'txt-1',
          pageId: 'pg-0',
          type: 'text',
          x: 40,
          y: 60,
          width: 260,
          height: 45,
          text: turkishSample,
          fontSize: 13,
          color: '#111827',
          align: 'left',
          bold: false,
          backgroundColor: '#f8fafc',
        },
        {
          id: 'hl-1',
          pageId: 'pg-0',
          type: 'highlight',
          x: 40,
          y: 120,
          width: 150,
          height: 18,
          strokeColor: 'transparent',
          fillColor: '#fde047',
          strokeWidth: 0,
          opacity: 0.35,
        },
        {
          id: 'rect-1',
          pageId: 'pg-0',
          type: 'rect',
          x: 40,
          y: 160,
          width: 120,
          height: 50,
          strokeColor: '#ef4444',
          fillColor: 'transparent',
          strokeWidth: 2,
          opacity: 1,
        },
        {
          id: 'arr-1',
          pageId: 'pg-0',
          type: 'arrow',
          x1: 50,
          y1: 240,
          x2: 180,
          y2: 280,
          color: '#2563eb',
          strokeWidth: 2,
          opacity: 1,
        },
        {
          id: 'draw-1',
          pageId: 'pg-0',
          type: 'draw',
          points: [
            { x: 60, y: 320 },
            { x: 90, y: 340 },
            { x: 130, y: 315 },
          ],
          color: '#059669',
          strokeWidth: 2.5,
          opacity: 1,
        },
        {
          id: 'sig-1',
          pageId: 'pg-0',
          type: 'signature',
          x: 300,
          y: 500,
          width: 140,
          height: 50,
          dataUrl: TINY_PNG_DATA_URL,
        },
      ],
      'pg-1': [
        {
          id: 'txt-rot90',
          pageId: 'pg-1',
          type: 'text',
          x: 60,
          y: 80,
          width: 220,
          height: 36,
          text: `90° ${turkishSample}`,
          fontSize: 12,
          color: '#000000',
          align: 'center',
          bold: true,
        },
      ],
    };

    const exported = await exportDocumentToPdf({
      sources: { s1: source },
      pages,
      annotationsByPage,
      fontBytes: { regular: REGULAR_FONT, bold: BOLD_FONT },
    });

    expect(exported.byteLength).toBeGreaterThan(1000);

    const reloaded = await PDFDocument.load(exported);
    expect(reloaded.getPageCount()).toBe(4);
    expect(reloaded.getPage(0).getRotation().angle).toBe(0);
    expect(reloaded.getPage(1).getRotation().angle).toBe(90);
    expect(reloaded.getPage(2).getRotation().angle).toBe(180);
    expect(reloaded.getPage(3).getRotation().angle).toBe(270);

    // Extract pages 2 and 4
    const extracted = await extractPagesToPdf(
      {
        sources: { s1: source },
        pages,
        annotationsByPage,
        fontBytes: { regular: REGULAR_FONT, bold: BOLD_FONT },
      },
      ['pg-1', 'pg-3'],
    );
    const extractedDoc = await PDFDocument.load(extracted);
    expect(extractedDoc.getPageCount()).toBe(2);
    expect(extractedDoc.getPage(0).getRotation().angle).toBe(90);
    expect(extractedDoc.getPage(1).getRotation().angle).toBe(270);
  });

  it('round-trips Smart Text Edit on 0°/90°/180°/270° rotated pages with CropBox offsets and extra in-app rotation', async () => {
    const srcDoc = await PDFDocument.create();
    const helvetica = await srcDoc.embedFont(StandardFonts.Helvetica);
    const rotations: Rotation[] = [0, 90, 180, 270];

    for (const rot of rotations) {
      const p = srcDoc.addPage([600, 800]);
      p.setCropBox(24, 24, 552, 752);
      p.setRotation(degrees(rot));
      p.drawText(`Rotation ${rot} deg`, { x: 60, y: 700, size: 18, font: helvetica });
    }
    const srcBytes = await srcDoc.save();
    const proxy = await pdfjs.getDocument({ data: srcBytes.slice(), verbosity: 0 }).promise;

    const source: PdfSource = { id: 's-rot', name: 'rotated.pdf', bytes: srcBytes };
    // Simulate original rotation + an extra in-app 90° rotation on page 1 (90° -> 180°)
    const extraRots: Rotation[] = [0, 90, 0, 0];
    const pages: PageEntry[] = rotations.map((rot, idx) => ({
      id: `rpg-${idx}`,
      sourceId: 's-rot',
      sourcePageIndex: idx,
      originalRotation: rot,
      extraRotation: extraRots[idx],
      cropBox: { x: 24, y: 24, width: 552, height: 752 },
    }));

    const annotationsByPage: Record<string, Annotation[]> = {};
    const expectedAfterExport: Array<{
      x: number;
      y: number;
      width: number;
      height: number;
      textRotation: Rotation;
      replacement: string;
    }> = [];

    for (let i = 0; i < pages.length; i += 1) {
      const entry = pages[i];
      const effRot = normalizeRotation(entry.originalRotation + entry.extraRotation);
      const pdfPage = await proxy.getPage(i + 1);
      const vp = pdfPage.getViewport({ scale: 1, rotation: effRot });
      const tc = await pdfPage.getTextContent();
      const spans = buildSmartTextSpans(
        tc.items.filter((it): it is typeof it & RawTextContentItem => 'str' in it),
        vp.transform,
      );

      expect(spans).toHaveLength(1);
      const span = spans[0];
      expect(span.x).toBeGreaterThanOrEqual(0);
      expect(span.y).toBeGreaterThanOrEqual(0);
      expect(span.x + span.width).toBeLessThanOrEqual(vp.width + 1);
      expect(span.y + span.height).toBeLessThanOrEqual(vp.height + 1);
      expect(span.textRotation).toBe(effRot);

      const pad = 2;
      const isVertical = span.textRotation === 90 || span.textRotation === 270;
      const width = isVertical ? Math.max(18, span.width + pad * 2) : Math.max(40, span.width + pad * 4);
      const height = isVertical ? Math.max(40, span.height + pad * 4) : Math.max(18, span.height + pad * 2);
      const replacement = `Türkçe-${effRot}`;

      annotationsByPage[entry.id] = [
        {
          id: `smart-${i}`,
          pageId: entry.id,
          type: 'text',
          x: Math.max(0, span.x - pad),
          y: Math.max(0, span.y - pad),
          width,
          height,
          text: replacement,
          fontSize: Math.round(span.fontSize),
          color: '#111827',
          align: 'left',
          bold: false,
          backgroundColor: '#ffffff',
          textRotation: span.textRotation,
        },
      ];
      expectedAfterExport.push({
        x: span.x,
        y: span.y,
        width: span.width,
        height: span.height,
        textRotation: span.textRotation,
        replacement,
      });
    }

    const exportedBytes = await exportDocumentToPdf({
      sources: { 's-rot': source },
      pages,
      annotationsByPage,
      fontBytes: {
        regular: REGULAR_FONT,
        bold: BOLD_FONT,
        variants: {
          'serif-italic': SERIF_ITALIC_FONT,
          'mono-bold': MONO_BOLD_FONT,
        },
      },
      stripTextRegions: async (bytes, targets) => ({
        bytes,
        strippedIds: targets.map((t) => t.id),
      }),
    });

    const exportedProxy = await pdfjs.getDocument({ data: exportedBytes.slice(), verbosity: 0 }).promise;
    expect(exportedProxy.numPages).toBe(4);

    for (let i = 0; i < 4; i += 1) {
      const pdfPage = await exportedProxy.getPage(i + 1);
      const vp = pdfPage.getViewport({ scale: 1, rotation: pdfPage.rotate });
      const tc = await pdfPage.getTextContent();
      const spans = buildSmartTextSpans(
        tc.items.filter((it): it is typeof it & RawTextContentItem => 'str' in it),
        vp.transform,
      );
      const editedSpan = spans.find((s) => s.text.includes(expectedAfterExport[i].replacement));
      const exp = expectedAfterExport[i];
      expect(editedSpan).toBeDefined();
      expect(editedSpan!.textRotation).toBe(exp.textRotation);
      if (exp.textRotation === 0) {
        expect(Math.abs(editedSpan!.x - exp.x)).toBeLessThan(8);
        expect(Math.abs(editedSpan!.y - exp.y)).toBeLessThan(8);
      } else if (exp.textRotation === 90) {
        expect(Math.abs(editedSpan!.x + editedSpan!.width - (exp.x + exp.width))).toBeLessThan(8);
        expect(Math.abs(editedSpan!.y - exp.y)).toBeLessThan(8);
      } else if (exp.textRotation === 180) {
        expect(Math.abs(editedSpan!.x + editedSpan!.width - (exp.x + exp.width))).toBeLessThan(8);
        expect(Math.abs(editedSpan!.y + editedSpan!.height - (exp.y + exp.height))).toBeLessThan(8);
      } else {
        expect(Math.abs(editedSpan!.x - exp.x)).toBeLessThan(8);
        expect(Math.abs(editedSpan!.y + editedSpan!.height - (exp.y + exp.height))).toBeLessThan(8);
      }
    }
  });

  it('never wraps or drops trailing words/symbols in single-line direct PDF text edits', async () => {
    const srcDoc = await PDFDocument.create();
    srcDoc.addPage([600, 800]);
    const srcBytes = await srcDoc.save();
    const source: PdfSource = { id: 's-q27', name: 'q27.pdf', bytes: srcBytes };
    const pages: PageEntry[] = [
      {
        id: 'pg-q27',
        sourceId: 's-q27',
        sourcePageIndex: 0,
        originalRotation: 0,
        extraRotation: 0,
        cropBox: { x: 0, y: 0, width: 600, height: 800 },
      },
    ];

    const longLine = '27. Find the equation of ellipse if the distance between directrices is 10 and ε = 3/4.';
    const exported = await exportDocumentToPdf({
      sources: { 's-q27': source },
      pages,
      annotationsByPage: {
        'pg-q27': [
          {
            id: 'q27-edit',
            pageId: 'pg-q27',
            type: 'text',
            x: 50,
            y: 200,
            // Deliberately narrower than rendered Serif width to verify zero wrapping
            width: 240,
            height: 18,
            text: longLine,
            fontSize: 11,
            fontFamily: 'serif',
            color: '#111827',
            align: 'left',
            bold: false,
            italic: false,
            originalSpan: {
              pdfRect: { x: 50, y: 582, width: 240, height: 18 },
              visualRect: { x: 50, y: 200, width: 240, height: 18 },
              rawOrigins: [{ x: 50, y: 586 }],
              maskColor: '#ffffff',
              originalText: longLine,
            },
          },
        ],
      },
      fontBytes: {
        regular: REGULAR_FONT,
        bold: BOLD_FONT,
        variants: {
          'serif-regular': REGULAR_FONT,
        },
      },
      stripTextRegions: async (bytes, targets) => ({
        bytes,
        strippedIds: targets.map((t) => t.id),
      }),
    });

    const proxy = await pdfjs.getDocument({ data: exported.slice(), verbosity: 0 }).promise;
    const page = await proxy.getPage(1);
    const tc = await page.getTextContent();
    const fullText = tc.items
      .filter((it): it is typeof it & { str: string } => 'str' in it)
      .map((it) => it.str)
      .join(' ');
    expect(fullText).toContain('directrices is 10');
    expect(fullText).toContain('ε = 3/4.');
  });
});
