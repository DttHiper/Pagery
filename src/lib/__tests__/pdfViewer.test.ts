import { describe, expect, it } from 'vitest';
import {
  buildSmartTextSpans,
  detectFontStyle,
  enforceSmoothCanvasContext,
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
});
