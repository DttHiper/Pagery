import { describe, expect, it } from 'vitest';
import {
  getVisualPageSize,
  localTextPointToVisual,
  normalizeRotation,
  pdfPointToUiPoint,
  rotateAnnotation,
  uiPointToPdfPoint,
  uiRectToPdfRect,
  uiRotatedTextBaselineToPdf,
  uiTextBaselineToPdf,
} from '../pdfCoordinates';
import type { PdfBox, Rotation, TextAnnotation } from '../../types/pdf';

describe('pdfCoordinates', () => {
  const stdBox: PdfBox = { x: 0, y: 0, width: 600, height: 800 };
  const offsetBox: PdfBox = { x: 36, y: 48, width: 600, height: 800 };

  it('normalizes arbitrary angles to 0/90/180/270', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(90)).toBe(90);
    expect(normalizeRotation(360)).toBe(0);
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
  });

  it('computes visual page dimensions for all rotations', () => {
    expect(getVisualPageSize(stdBox, 0)).toEqual({ width: 600, height: 800 });
    expect(getVisualPageSize(stdBox, 90)).toEqual({ width: 800, height: 600 });
    expect(getVisualPageSize(stdBox, 180)).toEqual({ width: 600, height: 800 });
    expect(getVisualPageSize(stdBox, 270)).toEqual({ width: 800, height: 600 });
  });

  it('round-trips uiPointToPdfPoint and pdfPointToUiPoint across all rotations and CropBox offsets', () => {
    const rotations: Rotation[] = [0, 90, 180, 270];
    const boxes = [stdBox, offsetBox];
    const samplePoints = [
      { u: 0, v: 0 },
      { u: 120, v: 240 },
      { u: 415.5, v: 512.25 },
    ];

    for (const box of boxes) {
      for (const rot of rotations) {
        for (const pt of samplePoints) {
          const pdf = uiPointToPdfPoint(pt.u, pt.v, box, rot);
          const back = pdfPointToUiPoint(pdf.x, pdf.y, box, rot);
          expect(back.u).toBeCloseTo(pt.u, 6);
          expect(back.v).toBeCloseTo(pt.v, 6);
        }
      }
    }
  });

  it('maps top-left UI coordinates to expected PDF bottom-left coordinates for each rotation', () => {
    // 0°: (10, 20) -> (cx + 10, cy + H - 20)
    expect(uiPointToPdfPoint(10, 20, offsetBox, 0)).toEqual({
      x: 46,
      y: 828,
    });
    // 90°: (10, 20) -> (cx + 20, cy + 10)
    expect(uiPointToPdfPoint(10, 20, offsetBox, 90)).toEqual({
      x: 56,
      y: 58,
    });
    // 180°: (10, 20) -> (cx + W - 10, cy + 20)
    expect(uiPointToPdfPoint(10, 20, offsetBox, 180)).toEqual({
      x: 626,
      y: 68,
    });
    // 270°: (10, 20) -> (cx + W - 20, cy + H - 10)
    expect(uiPointToPdfPoint(10, 20, offsetBox, 270)).toEqual({
      x: 616,
      y: 838,
    });
  });

  it('maps UI rectangles and text baselines with rotation angle', () => {
    const r0 = uiRectToPdfRect({ x: 50, y: 100, width: 120, height: 40 }, stdBox, 0);
    expect(r0).toEqual({
      x: 50,
      y: 800 - 140,
      width: 120,
      height: 40,
      rotateDegrees: 0,
    });

    const t90 = uiTextBaselineToPdf(50, 100, offsetBox, 90);
    expect(t90).toEqual({
      x: offsetBox.x + 100,
      y: offsetBox.y + 50,
      rotateDegrees: 90,
    });
  });

  it('rotates annotations consistently when rotating a page 90° CW or CCW', () => {
    const ann: TextAnnotation = {
      id: 't1',
      pageId: 'p1',
      type: 'text',
      x: 100,
      y: 50,
      width: 120,
      height: 40,
      text: 'Merhaba',
      fontSize: 14,
      color: '#000000',
      align: 'left',
      bold: false,
    };
    const cw = rotateAnnotation(ann, 600, 800, 90) as TextAnnotation;
    expect(cw).toMatchObject({
      x: 710,
      y: 100,
      width: 40,
      height: 120,
      textRotation: 90,
    });

    const back = rotateAnnotation(cw, 800, 600, 270) as TextAnnotation;
    expect(back).toMatchObject({
      x: 100,
      y: 50,
      width: 120,
      height: 40,
      textRotation: 0,
    });
  });

  it('rotates originalSpan.visualRect along with TextAnnotation when rotating a page', () => {
    const ann: TextAnnotation = {
      id: 'smart-rot',
      pageId: 'p1',
      type: 'text',
      x: 100,
      y: 50,
      width: 120,
      height: 40,
      text: 'Şığöüç',
      fontSize: 14,
      color: '#000000',
      align: 'left',
      bold: false,
      originalSpan: {
        pdfRect: { x: 100, y: 710, width: 120, height: 40 },
        visualRect: { x: 100, y: 50, width: 120, height: 40 },
        rawOrigins: [{ x: 100, y: 715 }],
        maskColor: '#ffffff',
        originalText: 'Old',
      },
    };
    const cw = rotateAnnotation(ann, 600, 800, 90) as TextAnnotation;
    expect(cw.originalSpan?.visualRect).toEqual({
      x: 710,
      y: 100,
      width: 40,
      height: 120,
    });
    // pdfRect remains unchanged in raw PDF space
    expect(cw.originalSpan?.pdfRect).toEqual({ x: 100, y: 710, width: 120, height: 40 });
  });

  it('maps localTextPointToVisual and uiRotatedTextBaselineToPdf across all 16 pageRotation x textRotation combinations', () => {
    const rotations: Rotation[] = [0, 90, 180, 270];
    const box = { x: 100, y: 120, width: 160, height: 80 };

    for (const pageRot of rotations) {
      for (const textRot of rotations) {
        const lu = 12;
        const lv = 18;
        const vis = localTextPointToVisual(lu, lv, box, textRot);
        expect(vis.u).toBeGreaterThanOrEqual(box.x);
        expect(vis.u).toBeLessThanOrEqual(box.x + box.width);
        expect(vis.v).toBeGreaterThanOrEqual(box.y);
        expect(vis.v).toBeLessThanOrEqual(box.y + box.height);

        const mapped = uiRotatedTextBaselineToPdf(
          lu,
          lv,
          box,
          textRot,
          offsetBox,
          pageRot,
        );
        const back = pdfPointToUiPoint(mapped.x, mapped.y, offsetBox, pageRot);
        expect(back.u).toBeCloseTo(vis.u, 6);
        expect(back.v).toBeCloseTo(vis.v, 6);
        expect(mapped.rotateDegrees).toBe(normalizeRotation(pageRot - textRot));
      }
    }
  });
});
