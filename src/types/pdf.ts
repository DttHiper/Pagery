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
export type FontCategory =
  | 'sans'
  | 'serif'
  | 'math'
  | 'mono'
  | 'display'
  | 'handwriting';

export type CatalogFontId =
  | 'noto-sans'
  | 'inter'
  | 'roboto'
  | 'open-sans'
  | 'dm-sans'
  | 'plus-jakarta-sans'
  | 'montserrat'
  | 'poppins'
  | 'lato'
  | 'ibm-plex-sans'
  | 'noto-serif'
  | 'merriweather'
  | 'lora'
  | 'pt-serif'
  | 'libre-baskerville'
  | 'eb-garamond'
  | 'crimson-pro'
  | 'source-serif-4'
  | 'spectral'
  | 'bitter'
  | 'noto-sans-math'
  | 'stix-two-math'
  | 'stix-two-text'
  | 'cormorant-garamond'
  | 'newsreader'
  | 'literata'
  | 'vollkorn'
  | 'alegreya'
  | 'cardo'
  | 'old-standard-tt'
  | 'noto-sans-mono'
  | 'jetbrains-mono'
  | 'fira-code'
  | 'source-code-pro'
  | 'ibm-plex-mono'
  | 'roboto-mono'
  | 'space-mono'
  | 'inconsolata'
  | 'ubuntu-mono'
  | 'courier-prime'
  | 'playfair-display'
  | 'oswald'
  | 'raleway'
  | 'space-grotesk'
  | 'outfit'
  | 'manrope'
  | 'cinzel'
  | 'bebas-neue'
  | 'archivo'
  | 'fraunces'
  | 'caveat'
  | 'dancing-script'
  | 'great-vibes'
  | 'pacifico'
  | 'patrick-hand'
  | 'kalam'
  | 'courgette'
  | 'sacramento'
  | 'marck-script'
  | 'amatic-sc';

export type FontFamily = 'sans' | 'serif' | 'mono' | CatalogFontId;

export interface OriginalPdfTextSpan {
  pdfRect: PdfBox;
  visualRect: PdfBox;
  rawOrigins: Array<{ x: number; y: number }>;
  maskColor: string;
  originalText: string;
  source?: 'pdf' | 'ocr';
  matchedFontId?: FontFamily;
}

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
  fontFamily?: FontFamily;
  color: string;
  align: TextAlign;
  bold: boolean;
  italic?: boolean;
  backgroundColor?: string;
  textRotation?: Rotation;
  baselineOffset?: number;
  lineHeight?: number;
  originalSpan?: OriginalPdfTextSpan;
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
  fontFamily: FontFamily;
  textColor: string;
  textAlign: TextAlign;
  textBold: boolean;
  textItalic: boolean;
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
  fontFamily: FontFamily;
  align?: TextAlign;
  bold: boolean;
  italic: boolean;
  pdfRect: PdfBox;
  rawOrigins: Array<{ x: number; y: number }>;
  source?: 'pdf' | 'ocr';
  baselineOffset?: number;
  matchedFontId?: FontFamily;
  fontMatchExact?: boolean;
}

export type ShapeVariant = 'rect' | 'line' | 'arrow' | 'whiteout';
export type ZoomMode = 'custom' | 'fitWidth' | 'fitPage';
export type ThemeMode = 'dark' | 'light';
export type Locale = 'en' | 'tr';
