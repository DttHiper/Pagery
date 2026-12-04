import type {
  Annotation,
  DocumentSnapshot,
  PageEntry,
  PdfSource,
} from '../types/pdf';
import {
  getVisualPageSize,
  normalizeRotation,
  rotateAnnotation,
} from '../lib/pdfCoordinates';

export interface DocumentState {
  sources: Record<string, PdfSource>;
  past: DocumentSnapshot[];
  present: DocumentSnapshot;
  future: DocumentSnapshot[];
  activePageId: string | null;
  selectedAnnotationId: string | null;
  selectedPageIds: string[];
  filePath: string | null;
  fileName: string | null;
  isDirty: boolean;
}

export const initialDocumentState: DocumentState = {
  sources: {},
  past: [],
  present: { pages: [], annotationsByPage: {} },
  future: [],
  activePageId: null,
  selectedAnnotationId: null,
  selectedPageIds: [],
  filePath: null,
  fileName: null,
  isDirty: false,
};

const MAX_HISTORY = 80;

function pushSnapshot(
  state: DocumentState,
  nextPresent: DocumentSnapshot,
): DocumentState {
  const past = [...state.past, state.present].slice(-MAX_HISTORY);
  return {
    ...state,
    past,
    present: nextPresent,
    future: [],
    isDirty: true,
  };
}

export type DocumentAction =
  | {
      type: 'OPEN_DOCUMENT';
      source: PdfSource;
      pages: PageEntry[];
      filePath: string | null;
      fileName: string;
    }
  | {
      type: 'MERGE_DOCUMENT';
      source: PdfSource;
      pages: PageEntry[];
      insertAfterPageId?: string | null;
    }
  | { type: 'REORDER_PAGES'; fromIndex: number; toIndex: number }
  | { type: 'ROTATE_PAGE'; pageId: string; delta: 90 | 270 }
  | { type: 'DELETE_PAGE'; pageId: string }
  | { type: 'DUPLICATE_PAGE'; pageId: string; newPageId: string }
  | { type: 'ADD_ANNOTATION'; pageId: string; annotation: Annotation }
  | {
      type: 'UPDATE_ANNOTATION';
      pageId: string;
      annotationId: string;
      patch: Partial<Annotation>;
      recordHistory?: boolean;
    }
  | { type: 'DELETE_ANNOTATION'; pageId: string; annotationId: string }
  | { type: 'DISCARD_LAST_DIRECT_EDIT'; pageId: string; annotationId: string }
  | { type: 'SELECT_ANNOTATION'; annotationId: string | null }
  | { type: 'SET_ACTIVE_PAGE'; pageId: string | null }
  | { type: 'TOGGLE_PAGE_SELECTION'; pageId: string }
  | { type: 'CLEAR_PAGE_SELECTION' }
  | { type: 'MARK_SAVED'; filePath: string | null; fileName: string }
  | { type: 'UNDO' }
  | { type: 'REDO' };

export function documentReducer(
  state: DocumentState,
  action: DocumentAction,
): DocumentState {
  switch (action.type) {
    case 'OPEN_DOCUMENT':
      return {
        sources: { [action.source.id]: action.source },
        past: [],
        present: { pages: action.pages, annotationsByPage: {} },
        future: [],
        activePageId: action.pages[0]?.id ?? null,
        selectedAnnotationId: null,
        selectedPageIds: [],
        filePath: action.filePath,
        fileName: action.fileName,
        isDirty: false,
      };

    case 'MERGE_DOCUMENT': {
      const idx = action.insertAfterPageId
        ? state.present.pages.findIndex((p) => p.id === action.insertAfterPageId)
        : state.present.pages.length - 1;
      const insertAt = idx >= 0 ? idx + 1 : state.present.pages.length;
      const nextPages = [
        ...state.present.pages.slice(0, insertAt),
        ...action.pages,
        ...state.present.pages.slice(insertAt),
      ];
      return {
        ...pushSnapshot(state, {
          ...state.present,
          pages: nextPages,
        }),
        sources: { ...state.sources, [action.source.id]: action.source },
        activePageId: action.pages[0]?.id ?? state.activePageId,
      };
    }

    case 'REORDER_PAGES': {
      const { fromIndex, toIndex } = action;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.present.pages.length ||
        toIndex >= state.present.pages.length
      ) {
        return state;
      }
      const nextPages = [...state.present.pages];
      const [moved] = nextPages.splice(fromIndex, 1);
      nextPages.splice(toIndex, 0, moved);
      return pushSnapshot(state, { ...state.present, pages: nextPages });
    }

    case 'ROTATE_PAGE': {
      const target = state.present.pages.find((p) => p.id === action.pageId);
      if (!target) return state;
      const oldEffRot = normalizeRotation(
        target.originalRotation + target.extraRotation,
      );
      const oldVisual = getVisualPageSize(target.cropBox, oldEffRot);

      const nextPages = state.present.pages.map((p) =>
        p.id === action.pageId
          ? {
              ...p,
              extraRotation: normalizeRotation(p.extraRotation + action.delta),
            }
          : p,
      );
      const existingAnns = state.present.annotationsByPage[action.pageId] ?? [];
      const rotatedAnns = existingAnns.map((ann) =>
        rotateAnnotation(ann, oldVisual.width, oldVisual.height, action.delta),
      );
      return pushSnapshot(state, {
        pages: nextPages,
        annotationsByPage: {
          ...state.present.annotationsByPage,
          [action.pageId]: rotatedAnns,
        },
      });
    }

    case 'DELETE_PAGE': {
      if (state.present.pages.length <= 1) return state;
      const idx = state.present.pages.findIndex((p) => p.id === action.pageId);
      if (idx < 0) return state;
      const nextPages = state.present.pages.filter((p) => p.id !== action.pageId);
      const nextAnns = { ...state.present.annotationsByPage };
      delete nextAnns[action.pageId];
      const nextActive =
        state.activePageId === action.pageId
          ? nextPages[Math.min(idx, nextPages.length - 1)]?.id ?? null
          : state.activePageId;
      return {
        ...pushSnapshot(state, {
          pages: nextPages,
          annotationsByPage: nextAnns,
        }),
        activePageId: nextActive,
        selectedPageIds: state.selectedPageIds.filter((id) => id !== action.pageId),
        selectedAnnotationId: null,
      };
    }

    case 'DUPLICATE_PAGE': {
      const idx = state.present.pages.findIndex((p) => p.id === action.pageId);
      if (idx < 0) return state;
      const orig = state.present.pages[idx];
      const clone: PageEntry = { ...orig, id: action.newPageId };
      const nextPages = [
        ...state.present.pages.slice(0, idx + 1),
        clone,
        ...state.present.pages.slice(idx + 1),
      ];
      const origAnns = state.present.annotationsByPage[action.pageId] ?? [];
      const clonedAnns = origAnns.map((ann, i) => ({
        ...ann,
        id: `${ann.id}-copy-${action.newPageId}-${i}`,
        pageId: action.newPageId,
      }));
      return {
        ...pushSnapshot(state, {
          pages: nextPages,
          annotationsByPage: {
            ...state.present.annotationsByPage,
            [action.newPageId]: clonedAnns,
          },
        }),
        activePageId: action.newPageId,
      };
    }

    case 'ADD_ANNOTATION': {
      const list = state.present.annotationsByPage[action.pageId] ?? [];
      return {
        ...pushSnapshot(state, {
          ...state.present,
          annotationsByPage: {
            ...state.present.annotationsByPage,
            [action.pageId]: [...list, action.annotation],
          },
        }),
        selectedAnnotationId: action.annotation.id,
        activePageId: action.pageId,
      };
    }

    case 'UPDATE_ANNOTATION': {
      const list = state.present.annotationsByPage[action.pageId] ?? [];
      const nextList = list.map((ann) =>
        ann.id === action.annotationId
          ? ({ ...ann, ...action.patch } as Annotation)
          : ann,
      );
      const nextPresent: DocumentSnapshot = {
        ...state.present,
        annotationsByPage: {
          ...state.present.annotationsByPage,
          [action.pageId]: nextList,
        },
      };
      if (action.recordHistory === false) {
        return { ...state, present: nextPresent, isDirty: true };
      }
      return pushSnapshot(state, nextPresent);
    }

    case 'DELETE_ANNOTATION': {
      const list = state.present.annotationsByPage[action.pageId] ?? [];
      const nextList = list.filter((ann) => ann.id !== action.annotationId);
      return {
        ...pushSnapshot(state, {
          ...state.present,
          annotationsByPage: {
            ...state.present.annotationsByPage,
            [action.pageId]: nextList,
          },
        }),
        selectedAnnotationId:
          state.selectedAnnotationId === action.annotationId
            ? null
            : state.selectedAnnotationId,
      };
    }

    case 'DISCARD_LAST_DIRECT_EDIT': {
      const currList = state.present.annotationsByPage[action.pageId] ?? [];
      if (!currList.some((a) => a.id === action.annotationId)) return state;
      const prevSnapshot = state.past[state.past.length - 1];
      if (!prevSnapshot) return state;
      const prevList = prevSnapshot.annotationsByPage[action.pageId] ?? [];
      if (prevList.some((a) => a.id === action.annotationId)) return state;
      return {
        ...state,
        past: state.past.slice(0, -1),
        present: prevSnapshot,
        selectedAnnotationId:
          state.selectedAnnotationId === action.annotationId
            ? null
            : state.selectedAnnotationId,
        isDirty: state.past.length > 1,
      };
    }

    case 'SELECT_ANNOTATION':
      return { ...state, selectedAnnotationId: action.annotationId };

    case 'SET_ACTIVE_PAGE':
      return { ...state, activePageId: action.pageId };

    case 'TOGGLE_PAGE_SELECTION': {
      const exists = state.selectedPageIds.includes(action.pageId);
      return {
        ...state,
        selectedPageIds: exists
          ? state.selectedPageIds.filter((id) => id !== action.pageId)
          : [...state.selectedPageIds, action.pageId],
      };
    }

    case 'CLEAR_PAGE_SELECTION':
      return { ...state, selectedPageIds: [] };

    case 'MARK_SAVED':
      return {
        ...state,
        filePath: action.filePath,
        fileName: action.fileName,
        isDirty: false,
      };

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const nextPast = state.past.slice(0, -1);
      return {
        ...state,
        past: nextPast,
        present: previous,
        future: [state.present, ...state.future],
        selectedAnnotationId: null,
        isDirty: true,
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return {
        ...state,
        past: [...state.past, state.present],
        present: next,
        future: rest,
        selectedAnnotationId: null,
        isDirty: true,
      };
    }

    default:
      return state;
  }
}
