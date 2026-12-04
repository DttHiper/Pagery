import { describe, expect, it } from 'vitest';
import { documentReducer, initialDocumentState } from '../../store/documentReducer';
import type { PageEntry, PdfSource, TextAnnotation } from '../../types/pdf';

const makeSource = (id = 'src-1'): PdfSource => ({
  id,
  name: 'test.pdf',
  bytes: new Uint8Array([37, 80, 68, 70, 45]),
});

const makePage = (id: string, index: number): PageEntry => ({
  id,
  sourceId: 'src-1',
  sourcePageIndex: index,
  originalRotation: 0,
  extraRotation: 0,
  cropBox: { x: 0, y: 0, width: 600, height: 800 },
});

describe('documentReducer', () => {
  it('supports opening, adding annotations, undoing, and redoing', () => {
    let state = documentReducer(initialDocumentState, {
      type: 'OPEN_DOCUMENT',
      source: makeSource(),
      pages: [makePage('p1', 0), makePage('p2', 1)],
      filePath: '/tmp/test.pdf',
      fileName: 'test.pdf',
    });
    expect(state.isDirty).toBe(false);
    expect(state.present.pages).toHaveLength(2);

    const ann: TextAnnotation = {
      id: 'a1',
      pageId: 'p1',
      type: 'text',
      x: 20,
      y: 30,
      width: 100,
      height: 30,
      text: 'Hello',
      fontSize: 12,
      color: '#000000',
      align: 'left',
      bold: false,
    };

    state = documentReducer(state, {
      type: 'ADD_ANNOTATION',
      pageId: 'p1',
      annotation: ann,
    });
    expect(state.isDirty).toBe(true);
    expect(state.present.annotationsByPage.p1).toHaveLength(1);

    state = documentReducer(state, { type: 'UNDO' });
    expect(state.present.annotationsByPage.p1 ?? []).toHaveLength(0);

    state = documentReducer(state, { type: 'REDO' });
    expect(state.present.annotationsByPage.p1).toHaveLength(1);
  });

  it('reorders, duplicates, rotates, and refuses deleting the last page', () => {
    let state = documentReducer(initialDocumentState, {
      type: 'OPEN_DOCUMENT',
      source: makeSource(),
      pages: [makePage('p1', 0), makePage('p2', 1)],
      filePath: null,
      fileName: 'test.pdf',
    });

    state = documentReducer(state, {
      type: 'REORDER_PAGES',
      fromIndex: 0,
      toIndex: 1,
    });
    expect(state.present.pages.map((p) => p.id)).toEqual(['p2', 'p1']);

    state = documentReducer(state, {
      type: 'ROTATE_PAGE',
      pageId: 'p1',
      delta: 90,
    });
    expect(state.present.pages[1].extraRotation).toBe(90);

    state = documentReducer(state, {
      type: 'DUPLICATE_PAGE',
      pageId: 'p1',
      newPageId: 'p1-copy',
    });
    expect(state.present.pages).toHaveLength(3);

    state = documentReducer(state, { type: 'DELETE_PAGE', pageId: 'p2' });
    state = documentReducer(state, { type: 'DELETE_PAGE', pageId: 'p1-copy' });
    expect(state.present.pages).toHaveLength(1);

    // Deleting the last remaining page is a no-op
    const afterLastDelete = documentReducer(state, {
      type: 'DELETE_PAGE',
      pageId: 'p1',
    });
    expect(afterLastDelete.present.pages).toHaveLength(1);
  });
});
