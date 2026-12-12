import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import {
  loadPdfProxy,
  buildOcrTextSpans,
  buildSmartTextSpans,
  calibrateInlineFontSize,
  computeSafeCanvasSize,
  detectFontStyle,
  enforceSmoothCanvasContext,
  mergeNonOverlappingOcrSpans,
  sampleCanvasTextColor,
} from '../pdfViewer';

describe('enforceSmoothCanvasContext', () => {
  it('enables high-quality smoothing and ignores PDF.js attempts to disable it', () => {
    const fakeCtx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
    } as unknown as CanvasRenderingContext2D;

    enforceSmoothCanvasContext(fakeCtx);
    expect(fakeCtx.imageSmoothingEnabled).toBe(true);
    expect(fakeCtx.imageSmoothingQuality).toBe('high');

    // Simulate PDF.js CanvasGraphics turning smoothing off on upscaled images
    fakeCtx.imageSmoothingEnabled = false;
    expect(fakeCtx.imageSmoothingEnabled).toBe(true);

    // Calling again on the same context stays idempotent
    enforceSmoothCanvasContext(fakeCtx);
    expect(fakeCtx.imageSmoothingEnabled).toBe(true);
    expect(fakeCtx.imageSmoothingQuality).toBe('high');
  });
});

describe('buildSmartTextSpans', () => {
  it('extracts oriented bounding boxes and merges contiguous runs on 0°, 90°, 180°, and 270° rotated pages with CropBox offsets', () => {
    // CropBox [24, 24, 576, 776] (width 552, height 752)
    // Text at PDF (60, 700), font size 18, two adjacent runs "Hello" + "World"
    const itemA = {
      str: 'Hello',
      transform: [18, 0, 0, 18, 60, 700],
      width: 42,
      height: 18,
    };
    const itemB = {
      str: 'World',
      transform: [18, 0, 0, 18, 108, 700],
      width: 46,
      height: 18,
    };

    const viewports: Array<{
      rot: 0 | 90 | 180 | 270;
      vpTransform: number[];
      expectedTextRot: 0 | 90 | 180 | 270;
      expectedMinX: number;
      expectedMinY: number;
      expectedWidthGtHeight: boolean;
    }> = [
      {
        rot: 0,
        vpTransform: [1, 0, 0, -1, -24, 776],
        expectedTextRot: 0,
        expectedMinX: 36,
        expectedMinY: 76 - 18 * 0.88,
        expectedWidthGtHeight: true,
      },
      {
        rot: 90,
        vpTransform: [0, 1, 1, 0, -24, -24],
        expectedTextRot: 90,
        expectedMinX: 676 - 18 * 0.22,
        expectedMinY: 36,
        expectedWidthGtHeight: false,
      },
      {
        rot: 180,
        vpTransform: [-1, 0, 0, 1, 576, -24],
        expectedTextRot: 180,
        expectedMinX: 516 - 94,
        expectedMinY: 676 - 18 * 0.22,
        expectedWidthGtHeight: true,
      },
      {
        rot: 270,
        vpTransform: [0, -1, -1, 0, 776, 576],
        expectedTextRot: 270,
        expectedMinX: 76 - 18 * 0.88,
        expectedMinY: 516 - 94,
        expectedWidthGtHeight: false,
      },
    ];

    for (const tc of viewports) {
      const spans = buildSmartTextSpans([itemA, itemB], tc.vpTransform);
      expect(spans).toHaveLength(1);
      const span = spans[0];
      expect(span.text).toBe('Hello World');
      expect(span.textRotation).toBe(tc.expectedTextRot);
      expect(span.fontSize).toBe(18);
      expect(span.x).toBeCloseTo(tc.expectedMinX, 1);
      expect(span.y).toBeCloseTo(tc.expectedMinY, 1);
      if (tc.expectedWidthGtHeight) {
        expect(span.width).toBeGreaterThan(span.height);
      } else {
        expect(span.height).toBeGreaterThan(span.width);
      }
      expect(span.rawOrigins).toHaveLength(2);
      expect(span.rawOrigins[0]).toEqual({ x: 60, y: 700 });
      expect(span.pdfRect.width).toBeGreaterThan(80);
    }
  });

  it('detects Serif, Sans, Mono, Bold, and Italic font styles accurately', () => {
    expect(detectFontStyle('g_d0_f1', 'serif', 'TimesNewRomanPS-BoldItalicMT')).toEqual({
      fontFamily: 'serif',
      bold: true,
      italic: true,
    });
    expect(detectFontStyle('F2', 'monospace', 'CourierNewPSMT')).toEqual({
      fontFamily: 'mono',
      bold: false,
      italic: false,
    });
    expect(detectFontStyle('CMMI10')).toEqual({
      fontFamily: 'serif',
      bold: false,
      italic: true,
    });
    expect(detectFontStyle('Helvetica-Bold', 'sans-serif')).toEqual({
      fontFamily: 'sans',
      bold: true,
      italic: false,
    });
  });

  it('preserves zero-width symbol glyphs and calibrates inline font size cleanly', () => {
    const spans = buildSmartTextSpans(
      [
        {
          str: 'ε',
          transform: [11, 0, 0, 11, 100, 500],
          width: 0,
          height: 11,
          fontName: 'CMMI10',
        },
      ],
      [1, 0, 0, -1, 0, 800],
    );
    expect(spans).toHaveLength(1);
    expect(spans[0].width).toBeGreaterThanOrEqual(4);
    expect(spans[0].text).toBe('ε');

    const calibrated = calibrateInlineFontSize(
      'Find the equation of ellipse if the distance between directrices is 10',
      12,
      200,
      'serif',
      false,
      false,
    );
    expect(calibrated).toBeGreaterThanOrEqual(12 * 0.72);
    expect(calibrated).toBeLessThanOrEqual(12);
  });

  it('merges narrow glyphs, large slide headings, and mirrored Y transforms cleanly', () => {
    // Narrow glyph 'i' with width 0.4 + neighbor should not inflate to 6pt
    const narrowSpans = buildSmartTextSpans(
      [
        { str: 'i', transform: [10, 0, 0, 10, 50, 700], width: 0.4, height: 10 },
        { str: 'n', transform: [10, 0, 0, 10, 50.5, 700], width: 5, height: 10 },
      ],
      [1, 0, 0, -1, 0, 800],
    );
    expect(narrowSpans).toHaveLength(1);
    expect(narrowSpans[0].text).toBe('in');
    expect(narrowSpans[0].source).toBe('pdf');

    // Large 72pt slide heading with negative kerning (-8pt) and slight font size delta
    const largeSpans = buildSmartTextSpans(
      [
        { str: 'EQUIVALENT', transform: [72, 0, 0, 72, 100, 1200], width: 420, height: 72 },
        { str: 'FORM', transform: [68, 0, 0, 68, 512, 1200], width: 180, height: 68 },
      ],
      [1, 0, 0, -1, 0, 1536],
    );
    expect(largeSpans).toHaveLength(1);
    expect(largeSpans[0].text).toBe('EQUIVALENTFORM');

    // Mirrored negative-Y text transform aligns on the same baseline as upright text
    const mirrored = buildSmartTextSpans(
      [
        { str: 'Alpha', transform: [14, 0, 0, 14, 40, 500], width: 35, height: 14 },
        { str: 'Beta', transform: [14, 0, 0, -14, 80, 500], width: 30, height: 14 },
      ],
      [1, 0, 0, -1, 0, 800],
    );
    expect(mirrored).toHaveLength(1);
    expect(mirrored[0].text).toBe('Alpha Beta');
  });
});

describe('OCR spans, safe canvas sizing, and dark background ink sampling', () => {
  it('converts normalized OCR boxes into visual and rotation-invariant PDF spans and deduplicates overlap', () => {
    const cropBox = { x: 0, y: 0, width: 2752, height: 1536 };
    const ocrSpans = buildOcrTextSpans(
      [
        { text: 'EQUIVALENT FORM', x: 0.1, y: 0.2, width: 0.4, height: 0.05 },
        { text: 'Overlap Native', x: 0.05, y: 0.05, width: 0.1, height: 0.03 },
      ],
      2752,
      1536,
      cropBox,
      0,
    );
    expect(ocrSpans).toHaveLength(2);
    expect(ocrSpans[0].source).toBe('ocr');
    expect(ocrSpans[0].rawOrigins).toEqual([]);
    expect(ocrSpans[0].x).toBeCloseTo(275.2, 1);
    expect(ocrSpans[0].y).toBeCloseTo(307.2, 1);
    expect(ocrSpans[0].fontSize).toBeGreaterThan(50);

    const nativeSpan = {
      ...ocrSpans[1],
      id: 'span-0',
      source: 'pdf' as const,
      rawOrigins: [{ x: 140, y: 1450 }],
    };
    const merged = mergeNonOverlappingOcrSpans([nativeSpan], ocrSpans);
    expect(merged).toHaveLength(2);
    expect(merged.map((s) => s.text)).toEqual(['Overlap Native', 'EQUIVALENT FORM']);
  });

  it('caps large slide canvas backing stores within safe WebKit pixel limits', () => {
    const safe = computeSafeCanvasSize(2752 * 3, 1536 * 3, 2);
    expect(safe.width).toBeLessThanOrEqual(8192);
    expect(safe.height).toBeLessThanOrEqual(8192);
    expect(safe.width * safe.height).toBeLessThanOrEqual(12_000_000);
    expect(safe.scaleX).toBeGreaterThan(0);
    expect(safe.scaleY).toBeGreaterThan(0);
  });

  it('samples white text accurately on pure black (#000000) backgrounds without channel fallback bug', () => {
    const pixelData = new Uint8ClampedArray(10 * 10 * 4);
    for (let i = 0; i < 10 * 10; i += 1) {
      // Half black background, half bright white ink
      const isInk = i % 2 === 0;
      pixelData[i * 4] = isInk ? 250 : 0;
      pixelData[i * 4 + 1] = isInk ? 250 : 0;
      pixelData[i * 4 + 2] = isInk ? 250 : 0;
      pixelData[i * 4 + 3] = 255;
    }
    const fakeCanvas = {
      width: 100,
      height: 100,
      getContext: () => ({
        getImageData: () => ({ data: pixelData }),
      }),
    } as unknown as HTMLCanvasElement;

    const ink = sampleCanvasTextColor(
      fakeCanvas,
      { x: 10, y: 10, width: 10, height: 10 },
      '#000000',
      { scaleX: 1, scaleY: 1 },
    );
    expect(ink).toBe('#fafafa');
  });
});

it('loads unembedded Helvetica locally without PDF.js font warnings', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage().drawText('Pagery', { font });
  const log = vi.spyOn(console, 'log');
  try {
    const pdf = await loadPdfProxy(await doc.save());
    try {
      const page = await pdf.getPage(1);
      const text = await page.getTextContent();
      expect(text.items[0]).toMatchObject({ str: 'Pagery' });
      expect(log.mock.calls.flat().join(' ')).not.toMatch(/standardFontDataUrl|standard font|LiberationSans/i);
    } finally {
      await pdf.destroy();
    }
  } finally {
    log.mockRestore();
  }
});
