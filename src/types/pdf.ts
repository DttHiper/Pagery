export type Rotation = 0 | 90 | 180 | 270;

export interface PdfBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageEntry {
  id: string;
  sourceId: string;
  sourcePageIndex: number;
  originalRotation: Rotation;
  extraRotation: Rotation;
  cropBox: PdfBox;
}

export interface PdfSource {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export type ToolType =
  | 'select'
  | 'text'
  | 'smartText'
  | 'highlight'
  | 'rect'
  | 'whiteout'
  | 'line'
  | 'arrow'
  | 'draw'
  | 'signature';

export type TextAlign = 'left' | 'center' | 'right';

export interface BaseAnnotation {
  id: string;
  pageId: string;
  type: string;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  color: string;
  align: TextAlign;
  bold: boolean;
  backgroundColor?: string;
  textRotation?: Rotation;
}

export interface RectLikeAnnotation extends BaseAnnotation {
  type: 'highlight' | 'rect' | 'whiteout';
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  opacity: number;
}

export interface LineLikeAnnotation extends BaseAnnotation {
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
  opacity: number;
}

export interface DrawPoint {
  x: number;
  y: number;
}

export interface DrawAnnotation extends BaseAnnotation {
  type: 'draw';
  points: DrawPoint[];
  color: string;
  strokeWidth: number;
  opacity: number;
}

export interface SignatureAnnotation extends BaseAnnotation {
  type: 'signature';
  x: number;
  y: number;
  width: number;
  height: number;
  dataUrl: string;
  signatureId?: string;
}

export type Annotation =
  | TextAnnotation
  | RectLikeAnnotation
  | LineLikeAnnotation
  | DrawAnnotation
  | SignatureAnnotation;

export interface SavedSignature {
  id: string;
  name: string;
  dataUrl: string;
  createdAt: number;
}

export interface DocumentSnapshot {
  pages: PageEntry[];
  annotationsByPage: Record<string, Annotation[]>;
}

export interface ToolDefaults {
  fontSize: number;
  textColor: string;
  textAlign: TextAlign;
  textBold: boolean;
  highlightColor: string;
  highlightOpacity: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  shapeOpacity: number;
  drawColor: string;
  drawWidth: number;
  whiteoutColor: string;
}

export interface TextSpanBox {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  textRotation: Rotation;
}

export type ShapeVariant = 'rect' | 'line' | 'arrow' | 'whiteout';
export type ZoomMode = 'custom' | 'fitWidth' | 'fitPage';
export type ThemeMode = 'dark' | 'light';
export type Locale = 'en' | 'tr';
