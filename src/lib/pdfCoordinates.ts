import type { Annotation, PdfBox, Rotation } from '../types/pdf';

export function normalizeRotation(deg: number): Rotation {
  const norm = ((deg % 360) + 360) % 360;
  if (norm === 90 || norm === 180 || norm === 270) return norm;
  return 0;
}

/**
 * Returns the visual width and height (in unscaled PDF points) of a page
 * given its CropBox/MediaBox and effective rotation.
 */
export function getVisualPageSize(
  cropBox: PdfBox,
  rotation: Rotation,
): { width: number; height: number } {
  if (rotation === 90 || rotation === 270) {
    return { width: cropBox.height, height: cropBox.width };
  }
  return { width: cropBox.width, height: cropBox.height };
}

/**
 * Converts a point from top-left visual UI coordinates (u, v) in unscaled
 * PDF points into raw PDF bottom-left page coordinates (x, y), accounting for
 * CropBox origin (cx, cy) and page rotation (0 / 90 / 180 / 270).
 */
export function uiPointToPdfPoint(
  u: number,
  v: number,
  cropBox: PdfBox,
  rotation: Rotation,
): { x: number; y: number } {
  const { x: cx, y: cy, width: W, height: H } = cropBox;
  switch (rotation) {
    case 0:
      return { x: cx + u, y: cy + H - v };
    case 90:
      return { x: cx + v, y: cy + u };
    case 180:
      return { x: cx + W - u, y: cy + v };
    case 270:
      return { x: cx + W - v, y: cy + H - u };
  }
}

/**
 * Inverse of `uiPointToPdfPoint`: maps raw PDF coordinates (pdfX, pdfY) back
 * to top-left visual UI coordinates (u, v) in unscaled PDF points.
 */
export function pdfPointToUiPoint(
  pdfX: number,
  pdfY: number,
  cropBox: PdfBox,
  rotation: Rotation,
): { u: number; v: number } {
  const { x: cx, y: cy, width: W, height: H } = cropBox;
  const dx = pdfX - cx;
  const dy = pdfY - cy;
  switch (rotation) {
    case 0:
      return { u: dx, v: H - dy };
    case 90:
      return { u: dy, v: dx };
    case 180:
      return { u: W - dx, v: dy };
    case 270:
      return { u: H - dy, v: W - dx };
  }
}

/**
 * Converts a top-left visual rectangle { x, y, width, height } into pdf-lib
 * drawRectangle / drawImage parameters { x, y, width, height, rotateDegrees }
 * where (x, y) is the visual bottom-left corner in raw PDF coordinates and
 * width/height are rotated along with `rotateDegrees`.
 */
export function uiRectToPdfRect(
  rect: { x: number; y: number; width: number; height: number },
  cropBox: PdfBox,
  rotation: Rotation,
): { x: number; y: number; width: number; height: number; rotateDegrees: Rotation } {
  const anchor = uiPointToPdfPoint(rect.x, rect.y + rect.height, cropBox, rotation);
  return {
    x: anchor.x,
    y: anchor.y,
    width: rect.width,
    height: rect.height,
    rotateDegrees: rotation,
  };
}

/**
 * Converts a visual text baseline origin (u, baselineV) into raw PDF
 * drawText coordinates { x, y, rotateDegrees }.
 */
export function uiTextBaselineToPdf(
  u: number,
  baselineV: number,
  cropBox: PdfBox,
  rotation: Rotation,
): { x: number; y: number; rotateDegrees: Rotation } {
  const pt = uiPointToPdfPoint(u, baselineV, cropBox, rotation);
  return { x: pt.x, y: pt.y, rotateDegrees: rotation };
}

function rotatePointInVisualSpace(
  x: number,
  y: number,
  oldW: number,
  oldH: number,
  delta: 90 | 270,
): { x: number; y: number } {
  if (delta === 90) {
    return { x: oldH - y, y: x };
  }
  return { x: y, y: oldW - x };
}

function rotateBoxInVisualSpace(
  x: number,
  y: number,
  width: number,
  height: number,
  oldW: number,
  oldH: number,
  delta: 90 | 270,
): { x: number; y: number; width: number; height: number } {
  if (delta === 90) {
    return {
      x: oldH - (y + height),
      y: x,
      width: height,
      height: width,
    };
  }
  return {
    x: y,
    y: oldW - (x + width),
    width: height,
    height: width,
  };
}

/**
 * Transforms an annotation's visual coordinates when its host page is rotated
 * clockwise by 90° or counter-clockwise by 270° (90° CCW).
 */
export function rotateAnnotation(
  ann: Annotation,
  oldVisualWidth: number,
  oldVisualHeight: number,
  delta: 90 | 270,
): Annotation {
  switch (ann.type) {
    case 'text':
    case 'highlight':
    case 'rect':
    case 'whiteout':
    case 'signature': {
      const box = rotateBoxInVisualSpace(
        ann.x,
        ann.y,
        ann.width,
        ann.height,
        oldVisualWidth,
        oldVisualHeight,
        delta,
      );
      return { ...ann, ...box };
    }
    case 'line':
    case 'arrow': {
      const p1 = rotatePointInVisualSpace(
        ann.x1,
        ann.y1,
        oldVisualWidth,
        oldVisualHeight,
        delta,
      );
      const p2 = rotatePointInVisualSpace(
        ann.x2,
        ann.y2,
        oldVisualWidth,
        oldVisualHeight,
        delta,
      );
      return { ...ann, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
    }
    case 'draw': {
      return {
        ...ann,
        points: ann.points.map((pt) =>
          rotatePointInVisualSpace(pt.x, pt.y, oldVisualWidth, oldVisualHeight, delta),
        ),
      };
    }
  }
}
