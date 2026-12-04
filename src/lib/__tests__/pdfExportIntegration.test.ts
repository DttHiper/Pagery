import fs from 'node:fs';
import path from 'node:path';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { exportDocumentToPdf, extractPagesToPdf } from '../pdfExporter';
import type { Annotation, PageEntry, PdfSource } from '../../types/pdf';

const FONTS_DIR = path.resolve(__dirname, '../../assets/fonts');
const REGULAR_FONT = new Uint8Array(
  fs.readFileSync(path.join(FONTS_DIR, 'NotoSans-Regular.ttf')),
);
const BOLD_FONT = new Uint8Array(
  fs.readFileSync(path.join(FONTS_DIR, 'NotoSans-Bold.ttf')),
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
});
