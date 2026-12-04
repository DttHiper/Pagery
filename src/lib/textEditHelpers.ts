import type { Annotation, PdfBox, TextAnnotation, TextSpanBox } from '../types/pdf';

export function boxesMatch(a: PdfBox, b: PdfBox, tolerance = 0.75): boolean {
  return (
    Math.abs(a.x - b.x) <= tolerance &&
    Math.abs(a.y - b.y) <= tolerance &&
    Math.abs(a.width - b.width) <= tolerance &&
    Math.abs(a.height - b.height) <= tolerance
  );
}

/**
 * Finds an existing TextAnnotation on the page that already owns the given
 * original PDF text span (matching by rotation-invariant pdfRect or visualRect).
 */
export function findExistingSpanAnnotation(
  annotations: Annotation[],
  span: TextSpanBox,
): TextAnnotation | undefined {
  const spanVisual: PdfBox = {
    x: span.x,
    y: span.y,
    width: span.width,
    height: span.height,
  };
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    const ann = annotations[i];
    if (ann.type !== 'text' || !ann.originalSpan) continue;
    if (
      boxesMatch(ann.originalSpan.pdfRect, span.pdfRect, 0.75) ||
      boxesMatch(ann.originalSpan.visualRect, spanVisual, 1.0)
    ) {
      return ann;
    }
  }
  return undefined;
}

/**
 * Returns the topmost TextAnnotation whose bounding box contains `pt`
 * (within `pad` PDF points).
 */
export function findTextAnnotationAtPoint(
  annotations: Annotation[],
  pt: { x: number; y: number },
  pad = 2,
): TextAnnotation | undefined {
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    const ann = annotations[i];
    if (ann.type !== 'text') continue;
    if (
      pt.x >= ann.x - pad &&
      pt.x <= ann.x + ann.width + pad &&
      pt.y >= ann.y - pad &&
      pt.y <= ann.y + ann.height + pad
    ) {
      return ann;
    }
  }
  return undefined;
}

export type DoubleClickTarget =
  | { kind: 'existing'; annotation: TextAnnotation }
  | { kind: 'newSpan'; span: TextSpanBox }
  | null;

/**
 * Resolves what a double-click at `pt` in Select mode should edit:
 * 1. An existing TextAnnotation at `pt` (re-enters edit mode without duplicating).
 * 2. If a PDF text span at `pt` is already owned by a TextAnnotation, re-enters
 *    that existing annotation instead of creating a duplicate.
 * 3. Otherwise, opens a new direct edit on the hit PDF text span.
 */
export function resolveDoubleClickTarget(
  annotations: Annotation[],
  textSpans: TextSpanBox[],
  pt: { x: number; y: number },
): DoubleClickTarget {
  const existingAtPoint = findTextAnnotationAtPoint(annotations, pt, 2);
  if (existingAtPoint) {
    return { kind: 'existing', annotation: existingAtPoint };
  }

  const hitSpan = textSpans.find(
    (s) =>
      pt.x >= s.x - 2 &&
      pt.x <= s.x + s.width + 2 &&
      pt.y >= s.y - 2 &&
      pt.y <= s.y + s.height + 2,
  );
  if (!hitSpan) return null;

  const existingForSpan = findExistingSpanAnnotation(annotations, hitSpan);
  if (existingForSpan) {
    return { kind: 'existing', annotation: existingForSpan };
  }

  return { kind: 'newSpan', span: hitSpan };
}

/**
 * Excludes PDF text spans that already have an owning TextAnnotation so
 * Smart Text hitboxes never trigger duplicate annotations over edited spans.
 */
export function filterUnownedTextSpans(
  textSpans: TextSpanBox[],
  annotations: Annotation[],
): TextSpanBox[] {
  if (annotations.length === 0) return textSpans;
  return textSpans.filter((span) => !findExistingSpanAnnotation(annotations, span));
}
