import { describe, expect, it } from 'vitest';
import {
  filterUnownedTextSpans,
  findExistingSpanAnnotation,
  findTextAnnotationAtPoint,
  resolveDoubleClickTarget,
} from '../textEditHelpers';
import { rotateAnnotation } from '../pdfCoordinates';
import type { Annotation, TextAnnotation, TextSpanBox } from '../../types/pdf';

const sampleSpan: TextSpanBox = {
  id: 'span-1',
  text: 'Merhaba Dünya',
  x: 100,
  y: 200,
  width: 120,
  height: 18,
  fontSize: 14,
  textRotation: 0,
  fontFamily: 'sans',
  bold: false,
  italic: false,
  pdfRect: { x: 100, y: 582, width: 120, height: 18 },
  rawOrigins: [{ x: 100, y: 585 }],
};

const secondSpan: TextSpanBox = {
  id: 'span-2',
  text: 'İkinci Satır',
  x: 100,
  y: 240,
  width: 90,
  height: 18,
  fontSize: 14,
  textRotation: 0,
  fontFamily: 'sans',
  bold: false,
  italic: false,
  pdfRect: { x: 100, y: 542, width: 90, height: 18 },
  rawOrigins: [{ x: 100, y: 545 }],
};

function makeDirectEdit(overrides: Partial<TextAnnotation> = {}): TextAnnotation {
  return {
    id: 'smart-1',
    pageId: 'p1',
    type: 'text',
    x: 100,
    y: 200,
    width: 125,
    height: 19,
    text: 'Düzenlenmiş Metin',
    fontSize: 14,
    fontFamily: 'sans',
    color: '#111827',
    align: 'left',
    bold: false,
    italic: false,
    textRotation: 0,
    originalSpan: {
      pdfRect: { ...sampleSpan.pdfRect },
      visualRect: {
        x: sampleSpan.x,
        y: sampleSpan.y,
        width: sampleSpan.width,
        height: sampleSpan.height,
      },
      rawOrigins: sampleSpan.rawOrigins,
      maskColor: '#ffffff',
      originalText: sampleSpan.text,
    },
    ...overrides,
  };
}

describe('textEditHelpers', () => {
  it('finds an existing direct-edit annotation for a span instead of duplicating', () => {
    const edited = makeDirectEdit();
    expect(findExistingSpanAnnotation([edited], sampleSpan)).toEqual(edited);
    expect(findExistingSpanAnnotation([edited], secondSpan)).toBeUndefined();
  });

  it('finds an existing direct-edit annotation even after the box is moved or shortened', () => {
    const moved = makeDirectEdit({ x: 300, y: 400, width: 40, text: 'Kısa' });
    expect(findExistingSpanAnnotation([moved], sampleSpan)).toEqual(moved);
  });

  it('finds an existing direct-edit annotation even after page rotation via pdfRect', () => {
    const edited = makeDirectEdit();
    const rotated = rotateAnnotation(edited, 600, 800, 90) as TextAnnotation;
    const rotatedSpan: TextSpanBox = {
      ...sampleSpan,
      x: 582,
      y: 100,
      width: 18,
      height: 120,
      textRotation: 90,
    };
    expect(findExistingSpanAnnotation([rotated], rotatedSpan)).toEqual(rotated);
  });

  it('filters out spans already owned by a TextAnnotation in smartText mode', () => {
    const edited = makeDirectEdit();
    const unowned = filterUnownedTextSpans([sampleSpan, secondSpan], [edited]);
    expect(unowned).toEqual([secondSpan]);

    // When the annotation is deleted, the span becomes editable again
    expect(filterUnownedTextSpans([sampleSpan, secondSpan], [])).toEqual([
      sampleSpan,
      secondSpan,
    ]);
  });

  it('resolves double-click in Select mode to existing TextAnnotation before PDF spans', () => {
    const edited = makeDirectEdit();
    const target = resolveDoubleClickTarget(
      [edited],
      [sampleSpan, secondSpan],
      { x: 120, y: 208 },
    );
    expect(target).toEqual({ kind: 'existing', annotation: edited });
  });

  it('resolves double-click on an already-owned span area to its existing annotation even if moved', () => {
    const moved = makeDirectEdit({ x: 300, y: 400, width: 80, text: 'Taşınmış' });
    const target = resolveDoubleClickTarget(
      [moved],
      [sampleSpan, secondSpan],
      { x: 120, y: 208 },
    );
    expect(target).toEqual({ kind: 'existing', annotation: moved });
  });

  it('resolves double-click on an unedited PDF span to newSpan', () => {
    const edited = makeDirectEdit();
    const target = resolveDoubleClickTarget(
      [edited],
      [sampleSpan, secondSpan],
      { x: 120, y: 248 },
    );
    expect(target).toEqual({ kind: 'newSpan', span: secondSpan });
  });

  it('resolves double-click on a free-form TextAnnotation with no PDF spans', () => {
    const freeText: TextAnnotation = {
      id: 'txt-1',
      pageId: 'p1',
      type: 'text',
      x: 50,
      y: 60,
      width: 170,
      height: 36,
      text: 'Not',
      fontSize: 14,
      color: '#111827',
      align: 'left',
      bold: false,
    };
    const annotations: Annotation[] = [freeText];
    expect(findTextAnnotationAtPoint(annotations, { x: 80, y: 75 })).toEqual(freeText);
    expect(resolveDoubleClickTarget(annotations, [], { x: 80, y: 75 })).toEqual({
      kind: 'existing',
      annotation: freeText,
    });
    expect(resolveDoubleClickTarget(annotations, [], { x: 400, y: 400 })).toBeNull();
  });
});
