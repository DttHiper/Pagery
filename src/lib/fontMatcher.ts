import type { CatalogFontId, FontFamily, Rotation, TextAlign } from '../types/pdf';
import { FONT_CATALOG, type FontDefinition } from './fontCatalog';

const MATH_CONTENT_RE =
  /[∀∃∄∈∉∋⊂⊃⊆⊇∪∩∧∨¬⇒⇐⇔⟹⟺→←↔↦∂∇∑∏∫∬∭∮√∛∜∞≈≠≡≤≥≪≫±∓×÷⋅∗∘⊕⊗⊥∥∠ℝℕℤℚℂ₀-₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ]/u;

const MATH_CHAR_GLOBAL_RE =
  /[∀∃∄∈∉∋⊂⊃⊆⊇∪∩∧∨¬⇒⇐⇔⟹⟺→←↔↦∂∇∑∏∫∬∭∮√∛∜∞≈≠≡≤≥≪≫±∓×÷⋅∗∘⊕⊗⊥∥∠ℝℕℤℚℂ₀-₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓαβγδεϵζηθικλμνξπρστυφϕχψωΓΔΘΛΞΠΣΦΨΩ]/gu;

export function hasMathSymbols(text: string): boolean {
  return MATH_CONTENT_RE.test(text);
}

/**
 * Returns true only when mathematical symbols/operators dominate the span
 * (e.g., standalone equations like `∀ ε > 0, ∃ N(ε) : ...`), as opposed to
 * prose or headings containing a single arrow or symbol (e.g., `PROOF OF
 * NECESSITY (B ⟹ A)` or `A ⟹ B: A is sufficient for B`).
 */
export function isMathDominantText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const nonSpace = trimmed.replace(/\s+/g, '');
  if (!nonSpace.length) return false;

  const unicodeMath = (trimmed.match(MATH_CHAR_GLOBAL_RE) ?? []).length;
  const asciiMathOps = (trimmed.match(/[=<>|+\-*/^{}()[\]]/g) ?? []).length;
  const plainProseWords = (trimmed.match(/[A-Za-zĞŞİÖÜÇğşıöüç]{4,}/g) ?? []).length;

  // Prose/headings with 2+ real words and low math density are NOT math-dominant
  if (plainProseWords >= 2 && unicodeMath / nonSpace.length < 0.14 && (unicodeMath + asciiMathOps) / nonSpace.length < 0.32) {
    return false;
  }
  if (plainProseWords >= 1 && unicodeMath === 1 && asciiMathOps <= 2 && nonSpace.length >= 12) {
    return false;
  }
  if (unicodeMath > 0) {
    return unicodeMath / nonSpace.length >= 0.12 || unicodeMath >= 3 || (plainProseWords <= 1 && (unicodeMath + asciiMathOps) / nonSpace.length >= 0.25);
  }
  // Pure ASCII algebraic expressions like "|x_n - x_m| < e" with no prose words
  return plainProseWords === 0 && asciiMathOps >= 3 && asciiMathOps / nonSpace.length >= 0.28;
}

export interface ResolvedPdfFontMeta {
  name?: string;
  fallbackName?: string;
  bold?: boolean;
  italic?: boolean;
  isSerifFont?: boolean;
  isMonospace?: boolean;
}

export interface PdfFontMatchResult {
  fontFamily: CatalogFontId;
  bold: boolean;
  italic: boolean;
  /** True when the PDF font name matched a known catalog font or explicit alias. */
  exact: boolean;
}

export interface VisualFontMatchResult {
  fontFamily: CatalogFontId;
  bold: boolean;
  italic: boolean;
  /** Exact font size in visual PDF points measured directly from the matched font's ink height/width. */
  calibratedFontSize?: number;
  /** Exact distance from span.y to typographic baseline in visual PDF points. */
  calibratedBaselineOffset?: number;
  /** Optional small-caps case restoration (e.g., Title Case for Cinzel when OCR returned ALL CAPS). */
  calibratedText?: string;
}

/**
 * Normalizes a PostScript/PDF font name into clean lowercase tokens & a compact
 * alphanumeric key, stripping 6-letter subset prefixes and style suffixes.
 */
function normalizeFontNameParts(raw: string): {
  tokens: string[];
  spaced: string;
  compact: string;
  baseCompact: string;
} {
  const stripped = raw.replace(/^[A-Z]{6}\+/, '');
  const camelSplit = stripped
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  const spaced = camelSplit
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const tokens = spaced ? spaced.split(/\s+/) : [];
  const compact = tokens.join('');
  const baseTokens = tokens.filter(
    (t) =>
      !/^(regular|roman|normal|book|medium|semibold|demibold|demi|bold|extrabold|ultrabold|black|heavy|light|extralight|thin|italic|oblique|slant|bolditalic|mt|ps|psmt|std|pro|lt|var|vf|webfont|ttf|otf|w400|w500|w600|w700|400|500|600|700|800|900)$/.test(
        t,
      ),
  );
  const baseCompact = baseTokens.join('') || compact;
  return { tokens, spaced, compact, baseCompact };
}

/**
 * Matches a native PDF font's PostScript / subset name, PDF.js style family,
 * resolved `commonObjs` metadata, and optional character-width metric ratio to
 * the exact or closest bundled font in Pagery's 60-font studio library.
 */
export function matchPdfFontStyleDetailed(
  fontName: string,
  styleFontFamily?: string,
  loadedFontName?: string,
  sampleText = '',
  avgCharWidthRatio?: number,
  fontMeta?: ResolvedPdfFontMeta,
): PdfFontMatchResult {
  const rawLoaded = loadedFontName ?? fontMeta?.name ?? '';
  const cleanLoaded = rawLoaded.replace(/^[A-Z]{6}\+/, '');
  const cleanName = fontName.replace(/^[A-Z]{6}\+/, '');
  const fallback = fontMeta?.fallbackName ?? '';
  const combined = `${cleanName} ${styleFontFamily ?? ''} ${cleanLoaded} ${fallback}`.toLowerCase();

  const boldFromName = /bold|black|heavy|semibold|demi|cmbx|700|800|900/.test(combined);
  const italicFromName = /italic|oblique|slant|cmmi|cmti|cmsl/.test(combined);
  const bold = Boolean(fontMeta?.bold || boldFromName);
  const italic = Boolean(fontMeta?.italic || italicFromName);

  const nameSources = [cleanLoaded, cleanName]
    .filter((s) => s.trim().length > 0 && !/^g_d\d+_f\d+$/i.test(s.trim()))
    .map((s) => normalizeFontNameParts(s));

  if (
    styleFontFamily &&
    !/^(sans-serif|serif|monospace|cursive|fantasy|system-ui)$/i.test(styleFontFamily.trim())
  ) {
    nameSources.push(normalizeFontNameParts(styleFontFamily));
  }

  // 1. Direct exact / prefix / token-boundary alias match against our 60-font catalog
  let bestAliasMatch: { id: CatalogFontId; score: number } | null = null;
  for (const def of FONT_CATALOG) {
    for (const alias of def.aliases) {
      const aliasNorm = normalizeFontNameParts(alias);
      if (!aliasNorm.compact) continue;

      for (let srcIdx = 0; srcIdx < nameSources.length; srcIdx += 1) {
        const src = nameSources[srcIdx];
        const sourcePriority = srcIdx === 0 ? 40 : 0;
        let score = 0;

        if (src.baseCompact === aliasNorm.compact || src.compact === aliasNorm.compact) {
          score = 1000 + aliasNorm.compact.length + sourcePriority;
        } else if (
          aliasNorm.compact.length >= 4 &&
          (src.baseCompact.startsWith(aliasNorm.compact) ||
            src.compact.startsWith(aliasNorm.compact))
        ) {
          score = 500 + aliasNorm.compact.length + sourcePriority;
        } else if (
          src.spaced === aliasNorm.spaced ||
          src.spaced.startsWith(`${aliasNorm.spaced} `) ||
          src.spaced.endsWith(` ${aliasNorm.spaced}`) ||
          src.spaced.includes(` ${aliasNorm.spaced} `)
        ) {
          score = 250 + aliasNorm.compact.length + sourcePriority;
        } else if (
          aliasNorm.compact.length >= 5 &&
          (src.baseCompact.includes(aliasNorm.compact) || src.compact.includes(aliasNorm.compact))
        ) {
          score = 120 + aliasNorm.compact.length + sourcePriority;
        }

        if (score > 0) {
          if (def.id === alias || def.id.replace(/-/g, '') === aliasNorm.compact) {
            score += 20;
          }
          if (!bestAliasMatch || score > bestAliasMatch.score) {
            bestAliasMatch = { id: def.id, score };
          }
        }
      }
    }
  }

  if (bestAliasMatch) {
    if (
      bestAliasMatch.id === 'stix-two-text' &&
      sampleText.length > 0 &&
      hasMathSymbols(sampleText)
    ) {
      return { fontFamily: 'stix-two-math', bold, italic, exact: true };
    }
    return { fontFamily: bestAliasMatch.id, bold, italic, exact: true };
  }

  // 2. Generic class detection + character-width metric matching (non-exact fallback)
  const isMono =
    Boolean(fontMeta?.isMonospace) ||
    /mono|courier|consolas|menlo|fixed|typewriter|cmtt/.test(combined);
  const isSerif =
    !isMono &&
    (Boolean(fontMeta?.isSerifFont) ||
      /times|(?<!sans-)serif|georgia|garamond|cambria|palatino|roman|book|antiqua|charter|minion|century|libertine/.test(
        combined,
      ));
  const isScript = /script|hand|brush|cursive|callig/.test(combined);

  if (sampleText.length > 0 && isMathDominantText(sampleText)) {
    return {
      fontFamily: isMono ? 'jetbrains-mono' : isSerif ? 'stix-two-math' : 'noto-sans-math',
      bold,
      italic,
      exact: false,
    };
  }

  if (isMono) {
    if (avgCharWidthRatio && avgCharWidthRatio < 0.54) {
      return { fontFamily: 'inconsolata', bold, italic, exact: false };
    }
    return { fontFamily: 'noto-sans-mono', bold, italic, exact: false };
  }

  if (isScript) {
    return { fontFamily: 'caveat', bold, italic, exact: false };
  }

  if (isSerif) {
    if (
      avgCharWidthRatio &&
      Number.isFinite(avgCharWidthRatio) &&
      avgCharWidthRatio > 0.3 &&
      avgCharWidthRatio < 0.75
    ) {
      const candidates = FONT_CATALOG.filter(
        (d) => d.category === 'serif' || d.id === 'stix-two-text',
      );
      let best: CatalogFontId = 'noto-serif';
      let bestDiff = Infinity;
      for (const c of candidates) {
        const diff = Math.abs(c.avgWidthRatio - avgCharWidthRatio);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = c.id;
        }
      }
      return { fontFamily: best, bold, italic, exact: false };
    }
    return { fontFamily: 'noto-serif', bold, italic, exact: false };
  }

  if (
    avgCharWidthRatio &&
    Number.isFinite(avgCharWidthRatio) &&
    avgCharWidthRatio > 0.3 &&
    avgCharWidthRatio < 0.75
  ) {
    const candidates = FONT_CATALOG.filter((d) => d.category === 'sans');
    let best: CatalogFontId = 'inter';
    let bestDiff = Infinity;
    for (const c of candidates) {
      const diff = Math.abs(c.avgWidthRatio - avgCharWidthRatio);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = c.id;
      }
    }
    return { fontFamily: best, bold, italic, exact: false };
  }

  return { fontFamily: 'noto-sans', bold, italic, exact: false };
}

export function matchPdfFontStyle(
  fontName: string,
  styleFontFamily?: string,
  loadedFontName?: string,
  sampleText = '',
  avgCharWidthRatio?: number,
  fontMeta?: ResolvedPdfFontMeta,
): { fontFamily: CatalogFontId; bold: boolean; italic: boolean } {
  const { fontFamily, bold, italic } = matchPdfFontStyleDetailed(
    fontName,
    styleFontFamily,
    loadedFontName,
    sampleText,
    avgCharWidthRatio,
    fontMeta,
  );
  return { fontFamily, bold, italic };
}

// ── Automatic Text Alignment Detection ───────────────────────────────────────

export interface AlignmentBoxLike {
  id?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize?: number;
  textRotation?: Rotation;
}

/**
 * Infers the visual text alignment (`left`, `center`, or `right`) of a span by
 * analyzing sibling line axes (vertical blocks, multi-line headings, cards) and
 * page-level symmetry.
 */
export function detectSpanTextAlignment(
  span: AlignmentBoxLike,
  allSpans: ReadonlyArray<AlignmentBoxLike>,
  visualWidth: number,
): TextAlign {
  if ((span.textRotation ?? 0) !== 0 || visualWidth <= 0) {
    return 'left';
  }

  const fs = Math.max(8, span.fontSize ?? span.height);
  const sLeft = span.x;
  const sRight = span.x + span.width;
  const sCx = span.x + span.width / 2;
  const sCy = span.y + span.height / 2;

  // 1. Check vertically adjacent sibling lines that horizontally overlap
  let leftVotes = 0;
  let centerVotes = 0;
  let rightVotes = 0;
  let hasSameLinePeer = false;
  let hasCloseInlinePeer = false;

  for (const other of allSpans) {
    if (other === span || (span.id && other.id === span.id)) continue;
    if ((other.textRotation ?? 0) !== 0) continue;

    const oLeft = other.x;
    const oRight = other.x + other.width;
    const oCx = other.x + other.width / 2;
    const oCy = other.y + other.height / 2;

    // Detect side-by-side peer on the same horizontal row
    if (Math.abs(oCy - sCy) <= Math.max(span.height, other.height) * 0.6) {
      hasSameLinePeer = true;
      const hGap = Math.max(oLeft - sRight, sLeft - oRight);
      if (hGap <= Math.max(fs * 3.5, 36)) {
        hasCloseInlinePeer = true;
      }
      continue;
    }

    const vGap =
      other.y >= span.y
        ? other.y - (span.y + span.height)
        : span.y - (other.y + other.height);
    const maxRef = Math.max(fs, other.fontSize ?? other.height, span.height, other.height);
    if (vGap < -maxRef * 0.25 || vGap > maxRef * 2.8) continue;

    // Require horizontal overlap so adjacent columns/cards don't cross-vote
    const overlap = Math.min(sRight, oRight) - Math.max(sLeft, oLeft);
    const minW = Math.max(1, Math.min(span.width, other.width));
    if (overlap < minW * 0.35) continue;

    // Only informative when the two lines have noticeably different widths
    const widthDiff = Math.abs(span.width - other.width);
    if (widthDiff < Math.max(10, maxRef * 0.55)) continue;

    const edgeTol = Math.max(6, Math.min(20, maxRef * 0.35));
    const centerTol = Math.max(4, Math.min(14, maxRef * 0.22));
    const leftErr = Math.abs(sLeft - oLeft);
    const centerErr = Math.abs(sCx - oCx);
    const rightErr = Math.abs(sRight - oRight);

    if (centerErr <= centerTol && centerErr < leftErr * 0.35 && centerErr < rightErr * 0.35) {
      centerVotes += 1;
    } else if (leftErr <= edgeTol && leftErr < centerErr * 0.75 && leftErr < rightErr * 0.65) {
      leftVotes += 1;
    } else if (rightErr <= edgeTol && rightErr < centerErr * 0.75 && rightErr < leftErr * 0.65) {
      rightVotes += 1;
    }
  }

  // Inline segments sharing a sentence row with adjacent runs are always left-aligned
  if (hasCloseInlinePeer) {
    return 'left';
  }

  if (centerVotes > 0 && centerVotes >= leftVotes && centerVotes >= rightVotes) {
    return 'center';
  }
  if (rightVotes > 0 && rightVotes > leftVotes && rightVotes > centerVotes) {
    return 'right';
  }
  if (leftVotes > 0) {
    return 'left';
  }

  // 2. Standalone page-center symmetry (e.g. centered cover/summary headings or center labels)
  const leftMargin = sLeft;
  const rightMargin = visualWidth - sRight;
  const pageCenter = visualWidth / 2;
  const centerDelta = Math.abs(sCx - pageCenter);
  if (
    centerDelta <= visualWidth * 0.032 &&
    leftMargin >= visualWidth * 0.08 &&
    rightMargin >= visualWidth * 0.08 &&
    span.width <= visualWidth * 0.84
  ) {
    return 'center';
  }

  // 3. Standalone right-margin element (e.g. invoice date / right-aligned footer / page number)
  if (
    !hasSameLinePeer &&
    rightMargin <= visualWidth * 0.12 &&
    leftMargin >= visualWidth * 0.58 &&
    span.width <= visualWidth * 0.34
  ) {
    return 'right';
  }

  return 'left';
}

// ── Pixel-Level Visual Font Matching Engine ──────────────────────────────────

let catalogFontsPreloadPromise: Promise<void> | null = null;

/**
 * Ensures all 60 bundled local `@font-face` fonts (regular, bold, italic) are
 * loaded into the browser's font cache so offscreen canvas visual comparison
 * renders true glyphs instead of silent system fallbacks.
 */
export function ensureAllCatalogFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts?.load) {
    return Promise.resolve();
  }
  if (!catalogFontsPreloadPromise) {
    catalogFontsPreloadPromise = (async () => {
      const loads: Array<Promise<FontFace[]>> = [];
      for (const def of FONT_CATALOG) {
        const fam = `"${def.label}"`;
        loads.push(document.fonts.load(`400 32px ${fam}`, 'AbgEQ').catch(() => []));
        if (def.files.bold) {
          loads.push(document.fonts.load(`700 32px ${fam}`, 'AbgEQ').catch(() => []));
        }
        if (def.files.italic) {
          loads.push(document.fonts.load(`italic 400 32px ${fam}`, 'AbgEQ').catch(() => []));
        }
        if (def.files.boldItalic) {
          loads.push(document.fonts.load(`italic 700 32px ${fam}`, 'AbgEQ').catch(() => []));
        }
      }
      await Promise.all(loads);
    })();
  }
  return catalogFontsPreloadPromise;
}

export interface ContinuousInkMap {
  ink: Float32Array;
  width: number;
  height: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  inkPixels: number;
}

/**
 * Extracts a foreground-p90-normalized continuous `[0..1]` anti-aliased ink
 * intensity map from an RGBA image patch. Using a fast 64-bin foreground
 * percentile prevents JPEG/color overshoot pixels from thinning solid strokes,
 * matching canvas alpha curves on light, dark, and colored backgrounds.
 */
export function extractContinuousInkMap(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
): ContinuousInkMap {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const stepX = Math.max(1, Math.floor(w / 24));
  for (let x = 0; x < w; x += stepX) {
    const tOff = x * 4;
    const bOff = ((h - 1) * w + x) * 4;
    rs.push(rgba[tOff], rgba[bOff]);
    gs.push(rgba[tOff + 1], rgba[bOff + 1]);
    bs.push(rgba[tOff + 2], rgba[bOff + 2]);
  }
  const stepY = Math.max(1, Math.floor(h / 8));
  for (let y = 0; y < h; y += stepY) {
    const lOff = y * w * 4;
    const rOff = (y * w + (w - 1)) * 4;
    rs.push(rgba[lOff], rgba[rOff]);
    gs.push(rgba[lOff + 1], rgba[rOff + 1]);
    bs.push(rgba[lOff + 2], rgba[rOff + 2]);
  }
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  const bgR = rs[mid] ?? 255;
  const bgG = gs[mid] ?? 255;
  const bgB = bs[mid] ?? 255;

  const total = w * h;
  const dists = new Float32Array(total);
  let maxDist = 0;
  for (let i = 0; i < total; i += 1) {
    const o = i * 4;
    const d = Math.abs(rgba[o] - bgR) + Math.abs(rgba[o + 1] - bgG) + Math.abs(rgba[o + 2] - bgB);
    dists[i] = d;
    if (d > maxDist) maxDist = d;
  }

  const ink = new Float32Array(total);
  if (maxDist < 28) {
    return { ink, width: w, height: h, minX: 0, maxX: -1, minY: 0, maxY: -1, inkPixels: 0 };
  }

  // Estimate solid foreground ink distance via 64-bin histogram (85th percentile of fg pixels)
  const fgThresh = Math.max(22, maxDist * 0.42);
  const bins = new Int32Array(64);
  let fgCount = 0;
  for (let i = 0; i < total; i += 1) {
    const d = dists[i];
    if (d >= fgThresh) {
      const b = Math.min(63, Math.floor((d / maxDist) * 63));
      bins[b] += 1;
      fgCount += 1;
    }
  }
  let fgRefDist = maxDist;
  if (fgCount >= 8) {
    const targetRank = Math.floor(fgCount * 0.85);
    let acc = 0;
    for (let b = 0; b < 64; b += 1) {
      acc += bins[b];
      if (acc >= targetRank) {
        fgRefDist = Math.max(maxDist * 0.65, ((b + 0.5) / 63) * maxDist);
        break;
      }
    }
  }

  const noiseFloor = Math.max(14, fgRefDist * 0.12);
  const denom = Math.max(1, fgRefDist - noiseFloor);

  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  let inkPixels = 0;

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = row + x;
      const v = (dists[idx] - noiseFloor) / denom;
      if (v > 0) {
        const clamped = v > 1 ? 1 : v;
        ink[idx] = clamped;
      }
    }
  }

  // Strip disconnected border-touching intruder ink bands (e.g. ascenders/descenders
  // bleeding from an adjacent paragraph line above or below the OCR crop box).
  if (h >= 12) {
    const rowSums = new Float32Array(h);
    let maxRowSum = 0;
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      let rs = 0;
      for (let x = 0; x < w; x += 1) rs += ink[row + x];
      rowSums[y] = rs;
      if (rs > maxRowSum) maxRowSum = rs;
    }
    if (maxRowSum > 0) {
      const activeRowThresh = Math.max(0.4, maxRowSum * 0.025);
      // Find contiguous vertical row bands
      const bands: Array<{ y0: number; y1: number; mass: number }> = [];
      let y = 0;
      while (y < h) {
        while (y < h && rowSums[y] < activeRowThresh) y += 1;
        if (y >= h) break;
        const b0 = y;
        let mass = 0;
        while (y < h && rowSums[y] >= activeRowThresh) {
          mass += rowSums[y];
          y += 1;
        }
        bands.push({ y0: b0, y1: y - 1, mass });
      }
      if (bands.length >= 2) {
        // Primary text band = highest total ink mass
        let mainIdx = 0;
        for (let i = 1; i < bands.length; i += 1) {
          if (bands[i].mass > bands[mainIdx].mass) mainIdx = i;
        }
        const main = bands[mainIdx];
        const mainH = main.y1 - main.y0 + 1;
        for (let i = 0; i < bands.length; i += 1) {
          if (i === mainIdx) continue;
          const b = bands[i];
          const bh = b.y1 - b.y0 + 1;
          const touchesOuterBorder = b.y0 === 0 || b.y1 === h - 1;
          const isSmallIntruder = bh <= mainH * 0.45 && b.mass < main.mass * 0.3;
          if (touchesOuterBorder && isSmallIntruder) {
            for (let py = b.y0; py <= b.y1; py += 1) {
              ink.fill(0, py * w, (py + 1) * w);
            }
          }
        }
      }
    }
  }

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      if (ink[row + x] >= 0.22) {
        inkPixels += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  return { ink, width: w, height: h, minX, maxX, minY, maxY, inkPixels };
}

/**
 * Resamples a rectangular sub-region `[sx0..sx1, sy0..sy1]` of a float ink map
 * into a `(dstW, dstH)` float grid using bilinear interpolation.
 */
export function resampleGrid(
  src: Float32Array,
  srcW: number,
  sx0: number,
  sy0: number,
  sw: number,
  sh: number,
  dstW: number,
  dstH: number,
): Float32Array {
  const out = new Float32Array(dstW * dstH);
  const scaleX = sw / dstW;
  const scaleY = sh / dstH;

  for (let dy = 0; dy < dstH; dy += 1) {
    const fy = sy0 + (dy + 0.5) * scaleY - 0.5;
    const y0 = Math.max(sy0, Math.min(sy0 + sh - 1, Math.floor(fy)));
    const y1 = Math.min(sy0 + sh - 1, y0 + 1);
    const ty = Math.max(0, Math.min(1, fy - y0));
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = dy * dstW;

    for (let dx = 0; dx < dstW; dx += 1) {
      const fx = sx0 + (dx + 0.5) * scaleX - 0.5;
      const x0 = Math.max(sx0, Math.min(sx0 + sw - 1, Math.floor(fx)));
      const x1 = Math.min(sx0 + sw - 1, x0 + 1);
      const tx = Math.max(0, Math.min(1, fx - x0));

      const v00 = src[row0 + x0];
      const v10 = src[row0 + x1];
      const v01 = src[row1 + x0];
      const v11 = src[row1 + x1];
      const top = v00 + (v10 - v00) * tx;
      const bot = v01 + (v11 - v01) * tx;
      out[dstRow + dx] = top + (bot - top) * ty;
    }
  }
  return out;
}

/**
 * Applies a lightweight separable `[0.25, 0.5, 0.25]` 3×3 soft blur so minor
 * subpixel hinting / 1px tracking jitter never penalizes the true typeface.
 */
export function softBlurGrid(grid: Float32Array, w: number, h: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const l = x > 0 ? grid[row + x - 1] : grid[row + x];
      const c = grid[row + x];
      const r = x + 1 < w ? grid[row + x + 1] : grid[row + x];
      tmp[row + x] = 0.25 * l + 0.5 * c + 0.25 * r;
    }
  }

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    const upRow = (y > 0 ? y - 1 : y) * w;
    const dnRow = (y + 1 < h ? y + 1 : y) * w;
    for (let x = 0; x < w; x += 1) {
      out[row + x] = 0.25 * tmp[upRow + x] + 0.5 * tmp[row + x] + 0.25 * tmp[dnRow + x];
    }
  }
  return out;
}

function computeEdgeGrid(grid: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      const gx = grid[row + x + 1] - grid[row + x - 1];
      const gy = grid[row + w + x] - grid[row - w + x];
      out[row + x] = Math.abs(gx) + Math.abs(gy);
    }
  }
  return out;
}

interface GridStats {
  data: Float32Array;
  mean: number;
  norm: number;
}

function makeGridStats(data: Float32Array): GridStats {
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) sum += data[i];
  const mean = sum / Math.max(1, data.length);
  let sq = 0;
  for (let i = 0; i < data.length; i += 1) {
    const d = data[i] - mean;
    sq += d * d;
  }
  return { data, mean, norm: Math.sqrt(sq) || 1 };
}

function computeStatsNcc(target: GridStats, candData: Float32Array): number {
  const len = target.data.length;
  let cSum = 0;
  for (let i = 0; i < len; i += 1) cSum += candData[i];
  const cMean = cSum / Math.max(1, len);

  let dot = 0;
  let cSq = 0;
  for (let i = 0; i < len; i += 1) {
    const td = target.data[i] - target.mean;
    const cd = candData[i] - cMean;
    dot += td * cd;
    cSq += cd * cd;
  }
  const cNorm = Math.sqrt(cSq);
  if (cNorm < 1e-6) return -1;
  return dot / (target.norm * cNorm);
}

interface PreparedTargetGrid {
  raw: GridStats;
  blurred: Float32Array;
  mean: number;
  norm: number;
  edge?: GridStats;
  width: number;
  height: number;
  aspect: number;
  density: number;
}

function prepareTargetGrid(
  ink: Float32Array,
  srcW: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  targetH: number,
  maxDstW = 220,
  withEdges = false,
): PreparedTargetGrid {
  const aspect = rw / Math.max(1, rh);
  const dstW = Math.max(12, Math.min(maxDstW, Math.round(targetH * aspect)));
  const resampled = resampleGrid(ink, srcW, rx, ry, rw, rh, dstW, targetH);

  let rawSum = 0;
  for (let i = 0; i < resampled.length; i += 1) rawSum += resampled[i];
  const density = rawSum / Math.max(1, resampled.length);

  const rawStats = makeGridStats(resampled);
  const blurred = softBlurGrid(resampled, dstW, targetH);
  const blurStats = makeGridStats(blurred);
  const edge = withEdges ? makeGridStats(computeEdgeGrid(resampled, dstW, targetH)) : undefined;

  return {
    raw: rawStats,
    blurred,
    mean: blurStats.mean,
    norm: blurStats.norm,
    edge,
    width: dstW,
    height: targetH,
    aspect,
    density,
  };
}

/**
 * Computes Pearson Zero-Mean Normalized Cross-Correlation (`[-1..1]`) between
 * a prepared target grid and a candidate blurred grid of identical dimensions.
 */
export function computeSoftNcc(
  target: { blurred: Float32Array; mean: number; norm: number },
  candBlurred: Float32Array,
): number {
  return computeStatsNcc(
    { data: target.blurred, mean: target.mean, norm: target.norm },
    candBlurred,
  );
}

export interface InkWordBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Segments a tight line ink map into horizontal word bounding boxes.
 * When `expectedWordCount` is known (e.g., from OCR text), adaptively splits at
 * the `(expectedWordCount - 1)` widest inter-word whitespace gaps so multi-word
 * body sentences align 1-to-1 regardless of font size or tight spacing.
 */
export function segmentInkWords(
  map: ContinuousInkMap,
  expectedWordCount?: number,
): InkWordBox[] {
  if (map.maxX < map.minX || map.maxY < map.minY) return [];
  const fullLineH = map.maxY - map.minY + 1;
  const lineW = map.maxX - map.minX + 1;

  // Find the core vertical body band (x-height / cap-height rows with dense ink)
  // so ascender/descender bleed from adjacent lines never bridges inter-word gaps.
  const rowSums = new Float32Array(fullLineH);
  let maxRowSum = 0;
  for (let dy = 0; dy < fullLineH; dy += 1) {
    const row = (map.minY + dy) * map.width;
    let rs = 0;
    for (let x = 0; x < lineW; x += 1) rs += map.ink[row + map.minX + x];
    rowSums[dy] = rs;
    if (rs > maxRowSum) maxRowSum = rs;
  }

  // Locate the strongest contiguous vertical band (>= 25% of peak row ink)
  let coreStart = 0;
  let coreEnd = fullLineH - 1;
  if (maxRowSum > 0) {
    const coreThresh = maxRowSum * 0.25;
    let bestMass = -1;
    let y = 0;
    while (y < fullLineH) {
      while (y < fullLineH && rowSums[y] < coreThresh) y += 1;
      if (y >= fullLineH) break;
      const b0 = y;
      let mass = 0;
      while (y < fullLineH && rowSums[y] >= coreThresh) {
        mass += rowSums[y];
        y += 1;
      }
      if (mass > bestMass) {
        bestMass = mass;
        coreStart = b0;
        coreEnd = y - 1;
      }
    }
  }

  const coreY0 = map.minY + coreStart;
  const coreY1 = map.minY + coreEnd;
  const coreH = Math.max(4, coreY1 - coreY0 + 1);
  // Expand slightly around core for horizontal ink projection, without touching outer neighbor bleed
  const projY0 = Math.max(map.minY, coreY0 - Math.round(coreH * 0.25));
  const projY1 = Math.min(map.maxY, coreY1 + Math.round(coreH * 0.15));

  const colHasInk = new Uint8Array(lineW);
  for (let x = 0; x < lineW; x += 1) {
    let colSum = 0;
    for (let py = projY0; py <= projY1; py += 1) {
      colSum += map.ink[py * map.width + (map.minX + x)];
    }
    if (colSum > 0.22) colHasInk[x] = 1;
  }

  // Collect atomic ink runs and the whitespace gaps between them
  const runs: Array<{ x0: number; x1: number }> = [];
  let x = 0;
  while (x < lineW) {
    while (x < lineW && !colHasInk[x]) x += 1;
    if (x >= lineW) break;
    const start = x;
    while (x < lineW && colHasInk[x]) x += 1;
    runs.push({ x0: start, x1: x - 1 });
  }
  if (runs.length === 0) return [];

  const gaps: Array<{ index: number; width: number }> = [];
  for (let i = 0; i < runs.length - 1; i += 1) {
    gaps.push({ index: i, width: runs[i + 1].x0 - runs[i].x1 - 1 });
  }

  const splitAfter = new Set<number>();
  if (expectedWordCount && expectedWordCount > 1 && gaps.length >= expectedWordCount - 1) {
    const k = expectedWordCount - 1;
    const sorted = [...gaps].sort((a, b) => b.width - a.width);
    const minInterWord = sorted[k - 1].width;
    const maxIntraWord = sorted[k]?.width ?? 0;
    if (
      minInterWord >= 2 &&
      (maxIntraWord === 0 ||
        minInterWord >= maxIntraWord * 1.2 ||
        minInterWord >= Math.max(2, coreH * 0.18))
    ) {
      for (let i = 0; i < k; i += 1) {
        splitAfter.add(sorted[i].index);
      }
    }
  }

  if (splitAfter.size === 0 && (!expectedWordCount || expectedWordCount > 1)) {
    const minWordGap = Math.max(2, Math.round(coreH * 0.34));
    for (const g of gaps) {
      if (g.width >= minWordGap) splitAfter.add(g.index);
    }
  }

  const rawSegments: Array<{ x0: number; x1: number }> = [];
  let curStart = runs[0].x0;
  for (let i = 0; i < runs.length; i += 1) {
    if (i === runs.length - 1 || splitAfter.has(i)) {
      rawSegments.push({ x0: map.minX + curStart, x1: map.minX + runs[i].x1 });
      if (i + 1 < runs.length) curStart = runs[i + 1].x0;
    }
  }

  // Tighten each word vertically by expanding outward from the line's core band
  // and stopping at the first word-local blank row (eliminating adjacent-line bleed
  // while preserving connected ascenders, descenders, and i/j/Turkish diacritic dots).
  const words: InkWordBox[] = [];
  for (const seg of rawSegments) {
    const segW = seg.x1 - seg.x0 + 1;
    const hasInkInRow = (py: number) => {
      const row = py * map.width;
      for (let px = seg.x0; px <= seg.x1; px += 1) {
        if (map.ink[row + px] >= 0.22) return true;
      }
      return false;
    };

    let wy0 = coreY0;
    let wy1 = coreY1;
    // Shrink inward first if this specific word doesn't reach coreY0/coreY1
    while (wy0 < wy1 && !hasInkInRow(wy0)) wy0 += 1;
    while (wy1 > wy0 && !hasInkInRow(wy1)) wy1 -= 1;

    // Expand upward from wy0 (allowing a small <= 3px gap for i/j/İ/ö/ü/ğ diacritics
    // as long as the upper mark does NOT touch row 0 of the crop)
    let upBlank = 0;
    const maxDiacriticGap = Math.max(2, Math.min(4, Math.round(coreH * 0.22)));
    for (let py = wy0 - 1; py >= map.minY; py -= 1) {
      if (hasInkInRow(py)) {
        if (upBlank > 0 && py === 0) break;
        wy0 = py;
        upBlank = 0;
      } else {
        upBlank += 1;
        if (upBlank > maxDiacriticGap) break;
      }
    }

    // Expand downward from wy1 (connected descenders have 0-1px gap; stop at blank row
    // so the next line's ascenders are never merged into this word)
    let dnBlank = 0;
    for (let py = wy1 + 1; py <= map.maxY; py += 1) {
      if (hasInkInRow(py)) {
        if (dnBlank >= 1) break;
        wy1 = py;
      } else {
        dnBlank += 1;
        if (dnBlank >= 1) break;
      }
    }

    if (wy1 >= wy0 && segW >= 1) {
      words.push({
        x: seg.x0,
        y: wy0,
        width: segW,
        height: wy1 - wy0 + 1,
      });
    }
  }
  return words;
}

function toTitleCaseWord(word: string): string {
  if (word.length <= 1) return word;
  return word
    .split(/([-–—])/)
    .map((part) =>
      /^[-–—]$/.test(part) || part.length === 0
        ? part
        : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
    )
    .join('');
}

/**
 * Detects whether a word's first character rises noticeably above the rest of
 * the word (the classic Title-Case small-caps silhouette of Cinzel / Trajan).
 */
function hasSmallCapsSilhouette(
  map: ContinuousInkMap,
  box: InkWordBox,
  wordLen: number,
): boolean {
  if (wordLen < 3 || box.height < 8 || box.width < 12) return false;
  const splitX = box.x + Math.max(2, Math.round(box.width / Math.max(3, wordLen * 0.9)));
  const restEnd = box.x + box.width;
  if (splitX >= restEnd - 2) return false;

  let firstTop = box.y + box.height;
  let restTop = box.y + box.height;

  for (let y = box.y; y < box.y + box.height; y += 1) {
    const row = y * map.width;
    for (let x = box.x; x < splitX; x += 1) {
      if (map.ink[row + x] >= 0.28 && y < firstTop) firstTop = y;
    }
    for (let x = splitX + 1; x < restEnd; x += 1) {
      if (map.ink[row + x] >= 0.28 && y < restTop) restTop = y;
    }
  }

  return restTop - firstTop >= Math.max(1.5, box.height * 0.08);
}

let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function getScratchCanvas(minW: number, minH: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    scratchCanvas.width = Math.max(640, minW);
    scratchCanvas.height = Math.max(112, minH);
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  } else if (scratchCanvas.width < minW || scratchCanvas.height < minH) {
    scratchCanvas.width = Math.max(scratchCanvas.width, minW);
    scratchCanvas.height = Math.max(scratchCanvas.height, minH);
    scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  }
  return scratchCtx;
}

interface CandidateRenderResult {
  score: number;
  density: number;
}

/**
 * Renders `wordText` in a candidate font onto a reusable scratch canvas and
 * scores its visual similarity against a prepared target ink grid.
 */
function scoreCandidateOnWord(
  target: PreparedTargetGrid,
  wordText: string,
  def: FontDefinition,
  bold: boolean,
  italic: boolean,
  detailed = false,
): CandidateRenderResult {
  const renderSize = detailed ? 40 : 34;
  const baselineY = Math.round(renderSize * 1.55);
  const estH = Math.round(renderSize * 2.15);
  const estW = Math.min(2800, Math.max(120, Math.ceil(wordText.length * renderSize * 1.15) + 48));
  const ctx = getScratchCanvas(estW, estH);
  if (!ctx) return { score: -1, density: 0 };

  const mathStack = hasMathSymbols(wordText) ? ', "Noto Sans Math", "STIX Two Math"' : '';
  ctx.font = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${renderSize}px "${def.label}"${mathStack}`;
  const measuredW = Math.min(estW, Math.max(24, Math.ceil(ctx.measureText(wordText).width) + 32));
  ctx.clearRect(0, 0, measuredW, estH);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(wordText, 12, baselineY);

  const img = ctx.getImageData(0, 0, measuredW, estH).data;

  let minX = measuredW;
  let maxX = -1;
  let minY = estH;
  let maxY = -1;
  const alphaMap = new Float32Array(measuredW * estH);

  for (let y = 0; y < estH; y += 1) {
    const row = y * measuredW;
    for (let x = 0; x < measuredW; x += 1) {
      const a = img[(row + x) * 4 + 3] / 255;
      if (a > 0.02) {
        alphaMap[row + x] = a;
        if (a >= 0.14) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return { score: -1, density: 0 };

  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const candAspect = cw / Math.max(1, ch);

  const aspectErr = Math.abs(candAspect - target.aspect) / Math.max(target.aspect, 0.5);
  const aspectSim = Math.max(0, 1 - aspectErr);

  const resampled = resampleGrid(
    alphaMap,
    measuredW,
    minX,
    minY,
    cw,
    ch,
    target.width,
    target.height,
  );

  let sum = 0;
  for (let i = 0; i < resampled.length; i += 1) sum += resampled[i];
  const candDensity = sum / Math.max(1, resampled.length);
  const densitySim = Math.max(0, 1 - Math.abs(candDensity - target.density) / 0.26);

  const blurred = softBlurGrid(resampled, target.width, target.height);
  const softNcc = computeSoftNcc(target, blurred);

  if (!detailed || !target.edge) {
    return {
      score: 0.58 * softNcc + 0.24 * aspectSim + 0.18 * densitySim,
      density: candDensity,
    };
  }

  const sharpNcc = computeStatsNcc(target.raw, resampled);
  const edgeNcc = computeStatsNcc(target.edge, computeEdgeGrid(resampled, target.width, target.height));
  return {
    score:
      0.34 * sharpNcc +
      0.30 * softNcc +
      0.14 * edgeNcc +
      0.12 * aspectSim +
      0.10 * densitySim,
    density: candDensity,
  };
}

/**
 * Measures exact glyph ink height, width, and baseline offset of the winning
 * font to compute pixel-accurate `calibratedFontSize` and `calibratedBaselineOffset`.
 */
function calibrateMatchedFontMetrics(
  def: FontDefinition,
  bold: boolean,
  italic: boolean,
  text: string,
  useTitleCaseForCinzel: boolean,
  inkMap: ContinuousInkMap,
  cropOriginX: number,
  cropOriginY: number,
  rect: { x: number; y: number; width: number; height: number },
  scale: { scaleX: number; scaleY: number },
): { calibratedFontSize?: number; calibratedBaselineOffset?: number } {
  const renderSize = 48;
  const baselineY = 76;
  const estH = 108;
  const sampleText =
    useTitleCaseForCinzel && def.id === 'cinzel'
      ? text
          .split(/\s+/)
          .map((w) => toTitleCaseWord(w))
          .join(' ')
      : text;

  const estW = Math.min(3400, Math.max(160, Math.ceil(sampleText.length * renderSize * 1.15) + 48));
  const ctx = getScratchCanvas(estW, estH);
  if (!ctx) return {};

  const mathStack = hasMathSymbols(sampleText) ? ', "Noto Sans Math", "STIX Two Math"' : '';
  ctx.font = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${renderSize}px "${def.label}"${mathStack}`;
  const measuredAdv = ctx.measureText(sampleText).width;
  const drawW = Math.min(estW, Math.max(32, Math.ceil(measuredAdv) + 32));
  ctx.clearRect(0, 0, drawW, estH);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(sampleText, 12, baselineY);

  const img = ctx.getImageData(0, 0, drawW, estH).data;
  let minX = drawW;
  let maxX = -1;
  let minY = estH;
  let maxY = -1;
  for (let y = 0; y < estH; y += 1) {
    const row = y * drawW;
    for (let x = 0; x < drawW; x += 1) {
      if (img[(row + x) * 4 + 3] >= 36) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return {};

  const candInkH = maxY - minY + 1;
  const candInkW = maxX - minX + 1;
  const candBaseFromTop = Math.max(1, baselineY - minY);

  const targetVisH = (inkMap.maxY - inkMap.minY + 1) / Math.max(0.01, scale.scaleY);
  const targetVisW = (inkMap.maxX - inkMap.minX + 1) / Math.max(0.01, scale.scaleX);

  const sizeFromH = renderSize * (targetVisH / candInkH);
  // Compare width using actual un-clipped `measuredAdv` when long lines exceed `drawW`
  const effectiveCandW = measuredAdv + 24 > estW ? measuredAdv : candInkW;
  const sizeFromW = renderSize * (targetVisW / Math.max(1, effectiveCandW));

  let calibrated = sizeFromH;
  if (sampleText.length >= 4 && Number.isFinite(sizeFromW) && sizeFromW > 4) {
    const ratio = sizeFromW / Math.max(1, sizeFromH);
    if (ratio >= 0.84 && ratio <= 1.16) {
      calibrated = Math.min(sizeFromW * 1.015, sizeFromH * 0.65 + sizeFromW * 0.35);
    } else if (ratio < 0.84) {
      calibrated = Math.max(sizeFromH * 0.78, sizeFromW);
    }
    // If ratio > 1.16 (e.g. wide letter-spaced uppercase labels), keep exact height size
  }

  const calibratedFontSize = Math.max(6, Math.min(400, Math.round(calibrated * 10) / 10));
  const inkTopVisY = (cropOriginY + inkMap.minY) / Math.max(0.01, scale.scaleY);
  const inkTopInSpan = inkTopVisY - rect.y;
  const calibratedBaselineOffset =
    Math.round((inkTopInSpan + targetVisH * (candBaseFromTop / candInkH)) * 10) / 10;

  void cropOriginX;
  return { calibratedFontSize, calibratedBaselineOffset };
}

function estimateItalicFromInk(map: ContinuousInkMap): boolean {
  const h = map.maxY - map.minY + 1;
  const w = map.maxX - map.minX + 1;
  if (h < 12 || w < 8) return false;

  const colVar = (shear: number) => {
    const bins = new Float32Array(w + Math.ceil(Math.abs(shear) * h) + 2);
    const offset = shear < 0 ? Math.ceil(-shear * h) : 0;
    for (let y = 0; y < h; y += 1) {
      const shift = Math.round(shear * (h - 1 - y)) + offset;
      const row = (map.minY + y) * map.width;
      for (let x = 0; x < w; x += 1) {
        const v = map.ink[row + map.minX + x];
        if (v >= 0.25) bins[x + shift] += v;
      }
    }
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < bins.length; i += 1) {
      sum += bins[i];
      sumSq += bins[i] * bins[i];
    }
    const mean = sum / bins.length;
    return sumSq / bins.length - mean * mean;
  };

  return colVar(-0.2) > colVar(0) * 1.16;
}

/**
 * Pixel-accurate visual font matcher: renders candidate fonts from Pagery's
 * 60-font local library onto an offscreen canvas and compares them directly
 * against the rendered PDF page pixels using word-aligned sharp + soft + edge
 * NCC, aspect ratio similarity, and foreground-normalized stroke ink density.
 *
 * Returns exact/closest `fontFamily`, `bold`, `italic`, plus pixel-calibrated
 * `calibratedFontSize` and `calibratedBaselineOffset`.
 */
export async function matchVisualFontFromCanvasAsync(
  canvas: HTMLCanvasElement,
  rect: { x: number; y: number; width: number; height: number },
  text: string,
  scale: { scaleX: number; scaleY: number },
  textRotation: Rotation = 0,
): Promise<VisualFontMatchResult> {
  const trimmed = text.trim();
  const fallback = () => classifyVisualFontFromCanvas(canvas, rect, text, scale);
  if (!trimmed || typeof document === 'undefined') {
    return fallback();
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
    return fallback();
  }

  const padX = Math.max(2, Math.round(rect.height * 0.06 * scale.scaleX));
  const padY = Math.max(1, Math.min(3, Math.round(rect.height * 0.04 * scale.scaleY)));
  const x0 = Math.max(0, Math.floor(rect.x * scale.scaleX) - padX);
  const y0 = Math.max(0, Math.floor(rect.y * scale.scaleY) - padY);
  const x1 = Math.min(canvas.width, Math.ceil((rect.x + rect.width) * scale.scaleX) + padX);
  const y1 = Math.min(canvas.height, Math.ceil((rect.y + rect.height) * scale.scaleY) + padY);
  let w = x1 - x0;
  let h = y1 - y0;
  if (w < 8 || h < 8) {
    return fallback();
  }

  let rgba: Uint8ClampedArray;
  if (textRotation === 0) {
    rgba = ctx.getImageData(x0, y0, w, h).data;
  } else {
    const rotCanvas = document.createElement('canvas');
    const isSwap = textRotation === 90 || textRotation === 270;
    rotCanvas.width = isSwap ? h : w;
    rotCanvas.height = isSwap ? w : h;
    const rCtx = rotCanvas.getContext('2d', { willReadFrequently: true });
    if (!rCtx) return fallback();
    rCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
    rCtx.rotate((-textRotation * Math.PI) / 180);
    rCtx.drawImage(canvas, x0, y0, w, h, -w / 2, -h / 2, w, h);
    w = rotCanvas.width;
    h = rotCanvas.height;
    rgba = rCtx.getImageData(0, 0, w, h).data;
  }

  const inkMap = extractContinuousInkMap(rgba, w, h);
  if (inkMap.inkPixels < 12 || inkMap.maxX <= inkMap.minX || inkMap.maxY <= inkMap.minY) {
    return fallback();
  }

  await ensureAllCatalogFontsLoaded();

  const mathDominant = isMathDominantText(trimmed);
  const italicLikely = !mathDominant && estimateItalicFromInk(inkMap);

  const textWords = trimmed.split(/\s+/).filter(Boolean);
  const pixelWords = segmentInkWords(inkMap, textWords.length);

  interface WordPair {
    text: string;
    box: InkWordBox;
    smallCaps: boolean;
    cleanliness: number;
  }

  const pairs: WordPair[] = [];
  if (pixelWords.length === textWords.length && textWords.length >= 1) {
    // Verify 1-to-1 proportional width sanity so OCR missing spaces (e.g. "B→A:" vs "B ⟹ A:")
    // never misaligns every word in the sentence against the wrong pixel boxes.
    const totalChars = Math.max(1, textWords.reduce((s, w) => s + w.length, 0));
    const totalPixW = Math.max(1, pixelWords.reduce((s, b) => s + b.width, 0));
    let misalignedCount = 0;
    for (let idx = 0; idx < textWords.length; idx += 1) {
      const charShare = textWords[idx].length / totalChars;
      const pixShare = pixelWords[idx].width / totalPixW;
      const ratio = Math.max(charShare, 0.02) / Math.max(pixShare, 0.02);
      if (ratio > 2.3 || ratio < 1 / 2.3) {
        misalignedCount += 1;
      }
    }

    if (misalignedCount <= Math.floor(textWords.length * 0.2)) {
      const combined: WordPair[] = textWords.map((word, idx) => {
        const letters = (word.match(/[A-Za-zĞŞİÖÜÇğşıöüç]/g) ?? []).length;
        const digits = (word.match(/[0-9]/g) ?? []).length;
        const noisy = (word.match(/[&€|[\]{}→⟹≤≥∀∃]/gu) ?? []).length;
        const charShare = word.length / totalChars;
        const pixShare = pixelWords[idx].width / totalPixW;
        const ratio = Math.max(charShare, 0.02) / Math.max(pixShare, 0.02);
        const alignedOk = ratio <= 2.1 && ratio >= 1 / 2.1;
        const cleanliness = (alignedOk ? 0 : -50) + letters * 3 + digits - noisy * 8;
        return {
          text: word,
          box: pixelWords[idx],
          smallCaps:
            word.length >= 3 &&
            word === word.toUpperCase() &&
            /[A-ZĞŞİÖÜÇ]/.test(word) &&
            hasSmallCapsSilhouette(inkMap, pixelWords[idx], word.length),
          cleanliness,
        };
      });
      // Prefer longest clean alphabetic words (ignore OCR-garbled symbol tokens when real words exist)
      combined.sort((a, b) => b.cleanliness - a.cleanliness);
      for (const p of combined) {
        if (pairs.length >= 4) break;
        if (p.box.width >= 6 && p.box.height >= 6 && (p.cleanliness > 0 || pairs.length === 0)) {
          pairs.push(p);
        }
      }
    }
  }

  if (pairs.length === 0) {
    const fullBox: InkWordBox = {
      x: inkMap.minX,
      y: inkMap.minY,
      width: inkMap.maxX - inkMap.minX + 1,
      height: inkMap.maxY - inkMap.minY + 1,
    };
    pairs.push({
      text: trimmed,
      box: fullBox,
      smallCaps: false,
      cleanliness: trimmed.length,
    });
  }

  const catalogPool = mathDominant
    ? FONT_CATALOG.filter((d) =>
        [
          'noto-sans-math',
          'stix-two-math',
          'jetbrains-mono',
          'ibm-plex-mono',
          'fira-code',
          'noto-sans',
          'stix-two-text',
        ].includes(d.id),
      )
    : FONT_CATALOG.filter((d) => d.id !== 'noto-sans-math' && d.id !== 'stix-two-math');

  interface StyleCandidate {
    def: FontDefinition;
    bold: boolean;
    italic: boolean;
    score: number;
    avgDensity: number;
    usedTitleCase: boolean;
  }

  const candidates: StyleCandidate[] = [];
  for (const def of catalogPool) {
    candidates.push({
      def,
      bold: false,
      italic: false,
      score: -Infinity,
      avgDensity: 0,
      usedTitleCase: false,
    });
    if (def.files.bold) {
      candidates.push({
        def,
        bold: true,
        italic: false,
        score: -Infinity,
        avgDensity: 0,
        usedTitleCase: false,
      });
    }
    if (italicLikely && def.files.italic) {
      candidates.push({
        def,
        bold: false,
        italic: true,
        score: -Infinity,
        avgDensity: 0,
        usedTitleCase: false,
      });
      if (def.files.boldItalic) {
        candidates.push({
          def,
          bold: true,
          italic: true,
          score: -Infinity,
          avgDensity: 0,
          usedTitleCase: false,
        });
      }
    }
  }

  // Stage 1: Full-catalog scan on the cleanest longest word at H=26
  const primary = pairs[0];
  const primaryGrid = prepareTargetGrid(
    inkMap.ink,
    inkMap.width,
    primary.box.x,
    primary.box.y,
    primary.box.width,
    primary.box.height,
    26,
    300,
    false,
  );
  const primaryTitleCase = primary.smallCaps ? toTitleCaseWord(primary.text) : null;

  for (const cand of candidates) {
    let res = scoreCandidateOnWord(primaryGrid, primary.text, cand.def, cand.bold, cand.italic, false);
    if (primaryTitleCase && primaryTitleCase !== primary.text && cand.def.id === 'cinzel') {
      const resTitle = scoreCandidateOnWord(
        primaryGrid,
        primaryTitleCase,
        cand.def,
        cand.bold,
        cand.italic,
        false,
      );
      if (resTitle.score > res.score) {
        res = resTitle;
        cand.usedTitleCase = true;
      }
    }
    cand.score = res.score;
    cand.avgDensity = res.density;
  }

  candidates.sort((a, b) => b.score - a.score);

  // Keep top 12 candidates AND ensure both Regular & Bold variants of the top 6 families enter Stage 2
  const finalistSet = new Set<StyleCandidate>(candidates.slice(0, Math.min(12, candidates.length)));
  const topFamilies = new Set(Array.from(finalistSet).slice(0, 6).map((c) => c.def.id));
  for (const c of candidates) {
    if (topFamilies.has(c.def.id) && !c.italic) finalistSet.add(c);
  }
  const finalists = Array.from(finalistSet);

  // Stage 2: High-resolution sharp + soft + edge NCC across up to 4 clean words at H=36
  const hiResGrids = pairs.map((p) => ({
    pair: p,
    grid: prepareTargetGrid(
      inkMap.ink,
      inkMap.width,
      p.box.x,
      p.box.y,
      p.box.width,
      p.box.height,
      36,
      340,
      true,
    ),
    titleText: p.smallCaps ? toTitleCaseWord(p.text) : null,
  }));
  const avgTargetDensity =
    hiResGrids.reduce((acc, g) => acc + g.grid.density, 0) / Math.max(1, hiResGrids.length);

  for (const cand of finalists) {
    let scoreSum = 0;
    let densitySum = 0;
    let titleWins = 0;
    for (const item of hiResGrids) {
      let res = scoreCandidateOnWord(
        item.grid,
        item.pair.text,
        cand.def,
        cand.bold,
        cand.italic,
        true,
      );
      if (item.titleText && item.titleText !== item.pair.text && cand.def.id === 'cinzel') {
        const resTitle = scoreCandidateOnWord(
          item.grid,
          item.titleText,
          cand.def,
          cand.bold,
          cand.italic,
          true,
        );
        if (resTitle.score > res.score) {
          res = resTitle;
          titleWins += 1;
        }
      }
      scoreSum += res.score;
      densitySum += res.density;
    }
    cand.score = scoreSum / hiResGrids.length;
    cand.avgDensity = densitySum / hiResGrids.length;
    cand.usedTitleCase = titleWins > 0;
  }

  finalists.sort((a, b) => b.score - a.score);
  let best = finalists[0];
  if (!best || best.score < 0.15) {
    return fallback();
  }

  // SemiBold (600) weight tie-breaker between Regular (400) & Bold (700) of the winning family
  if (!best.italic && best.def.files.bold) {
    const regCand = finalists.find((c) => c.def.id === best.def.id && !c.bold && !c.italic);
    const boldCand = finalists.find((c) => c.def.id === best.def.id && c.bold && !c.italic);
    if (regCand && boldCand && boldCand.avgDensity > regCand.avgDensity + 0.015) {
      const relWeight =
        (avgTargetDensity - regCand.avgDensity) / (boldCand.avgDensity - regCand.avgDensity);
      if (!best.bold && regCand.score - boldCand.score < 0.022 && relWeight >= 0.44) {
        best = boldCand;
      } else if (best.bold && boldCand.score - regCand.score < 0.015 && relWeight <= 0.28) {
        best = regCand;
      }
    }
  }

  // Measure exact pixel-calibrated fontSize & baselineOffset directly from the matched font
  // Use cleaned union of word bounds when available so adjacent-line bleed never inflates height
  let cleanBounds = inkMap;
  if (pixelWords.length > 0) {
    let cMinX = inkMap.width;
    let cMaxX = -1;
    let cMinY = inkMap.height;
    let cMaxY = -1;
    for (const wb of pixelWords) {
      if (wb.x < cMinX) cMinX = wb.x;
      if (wb.x + wb.width - 1 > cMaxX) cMaxX = wb.x + wb.width - 1;
      if (wb.y < cMinY) cMinY = wb.y;
      if (wb.y + wb.height - 1 > cMaxY) cMaxY = wb.y + wb.height - 1;
    }
    if (cMaxX > cMinX && cMaxY > cMinY) {
      cleanBounds = { ...inkMap, minX: cMinX, maxX: cMaxX, minY: cMinY, maxY: cMaxY };
    }
  }

  // Restore per-word small-caps / Title Case ONLY for Cinzel headings where OCR
  // flattened lowercase small-caps into ALL CAPS (verified directly from pixel heights).
  let calibratedText: string | undefined;
  if (
    best.def.id === 'cinzel' &&
    best.usedTitleCase &&
    pixelWords.length === textWords.length &&
    textWords.length >= 1
  ) {
    let lineTopY = Infinity;
    let lineMaxH = 0;
    for (const wb of pixelWords) {
      if (wb.y < lineTopY) lineTopY = wb.y;
      if (wb.height > lineMaxH) lineMaxH = wb.height;
    }
    let changed = false;
    const restored = textWords.map((word, idx) => {
      if (word !== word.toUpperCase() || !/[A-ZĞŞİÖÜÇ]/.test(word)) {
        return word;
      }
      const wb = pixelWords[idx];
      // If the entire word sits visibly lower than the line's full-cap top (e.g. "of", "for", "a"),
      // it was rendered in all-lowercase small-caps in the original PDF.
      if (
        idx > 0 &&
        lineMaxH >= 10 &&
        wb.y - lineTopY >= Math.max(1.5, lineMaxH * 0.07) &&
        /^[A-ZĞŞİÖÜÇ]{1,4}$/.test(word)
      ) {
        changed = true;
        return word.toLowerCase();
      }
      if (word.length >= 3 && /[A-ZĞŞİÖÜÇ]{3}/.test(word)) {
        changed = true;
        return toTitleCaseWord(word);
      }
      return word;
    });
    if (changed) {
      calibratedText = restored.join(' ');
    }
  }

  const calibrated =
    textRotation === 0
      ? calibrateMatchedFontMetrics(
          best.def,
          best.bold,
          best.italic,
          calibratedText ?? trimmed,
          best.usedTitleCase && !calibratedText,
          cleanBounds,
          x0,
          y0,
          rect,
          scale,
        )
      : {};

  return {
    fontFamily: best.def.id,
    bold: best.bold,
    italic: best.italic,
    ...calibrated,
    ...(calibratedText ? { calibratedText } : {}),
  };
}

/**
 * Fast synchronous visual font classifier used during initial page-wide OCR
 * batching (and as a fallback when no browser canvas/DOM is present).
 * When the user clicks any span to edit it, `matchVisualFontFromCanvasAsync`
 * runs full 60-font pixel-level comparison for exact/closest accuracy.
 */
export function classifyVisualFontFromCanvas(
  canvas: HTMLCanvasElement,
  rect: { x: number; y: number; width: number; height: number },
  text: string,
  scale: { scaleX: number; scaleY: number },
): { fontFamily: CatalogFontId; bold: boolean; italic: boolean } {
  const trimmed = text.trim();
  const isMath = isMathDominantText(trimmed);

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
    return {
      fontFamily: isMath ? 'noto-sans-math' : 'inter',
      bold: false,
      italic: false,
    };
  }

  const x0 = Math.max(0, Math.floor(rect.x * scale.scaleX));
  const y0 = Math.max(0, Math.floor(rect.y * scale.scaleY));
  const x1 = Math.min(canvas.width, Math.ceil((rect.x + rect.width) * scale.scaleX));
  const y1 = Math.min(canvas.height, Math.ceil((rect.y + rect.height) * scale.scaleY));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 6 || h < 6) {
    return {
      fontFamily: isMath ? 'noto-sans-math' : 'inter',
      bold: false,
      italic: false,
    };
  }

  const img = ctx.getImageData(x0, y0, w, h).data;
  const inkMap = extractContinuousInkMap(img, w, h);
  if (inkMap.inkPixels < 8) {
    return {
      fontFamily: isMath ? 'noto-sans-math' : 'inter',
      bold: false,
      italic: false,
    };
  }

  const mask = new Uint8Array(w * h);
  let inkCount = 0;
  for (let i = 0; i < w * h; i += 1) {
    if (inkMap.ink[i] >= 0.25) {
      mask[i] = 1;
      inkCount += 1;
    }
  }
  if (inkCount < 8) {
    return {
      fontFamily: isMath ? 'noto-sans-math' : 'inter',
      bold: false,
      italic: false,
    };
  }

  // 1. Stroke thickness -> Bold
  let perimeter = 0;
  let hEdges = 0;
  let vEdges = 0;
  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      if (!mask[row + x]) continue;
      const top = mask[row - w + x];
      const bot = mask[row + w + x];
      const lft = mask[row + x - 1];
      const rgt = mask[row + x + 1];
      if (!top || !bot || !lft || !rgt) perimeter += 1;
      if (!top || !bot) hEdges += 1;
      if (!lft || !rgt) vEdges += 1;
    }
  }
  const strokeWidth = (2 * inkCount) / Math.max(1, perimeter);
  const relStroke = strokeWidth / Math.max(6, h);
  const bold = relStroke > 0.165;

  // 2. Shear variance -> Italic
  const italic = !isMath && h >= 14 && estimateItalicFromInk(inkMap);

  // 3. Monospace pitch check via character column spans
  const colCounts = new Int32Array(w);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      if (mask[row + x]) colCounts[x] += 1;
    }
  }
  const centers: number[] = [];
  let inRun = false;
  let runStart = 0;
  for (let x = 0; x < w; x += 1) {
    if (colCounts[x] > 0 && !inRun) {
      inRun = true;
      runStart = x;
    } else if (colCounts[x] === 0 && inRun) {
      inRun = false;
      if (x - runStart >= 2) centers.push((runStart + x - 1) / 2);
    }
  }
  if (inRun && w - runStart >= 2) centers.push((runStart + w - 1) / 2);

  let isMonospace = false;
  if (centers.length >= 6) {
    const steps: number[] = [];
    for (let i = 1; i < centers.length; i += 1) {
      const d = centers[i] - centers[i - 1];
      if (d > h * 0.25 && d < h * 1.35) steps.push(d);
    }
    if (steps.length >= 5) {
      const meanStep = steps.reduce((a, b) => a + b, 0) / steps.length;
      const variance =
        steps.reduce((a, b) => a + (b - meanStep) * (b - meanStep), 0) / steps.length;
      const cv = Math.sqrt(variance) / Math.max(1, meanStep);
      if (cv < 0.145) isMonospace = true;
    }
  }

  if (isMath) {
    return {
      fontFamily: isMonospace ? 'jetbrains-mono' : 'noto-sans-math',
      bold: false,
      italic: false,
    };
  }

  // 4. Serif / Small-Caps Display / Sans heuristics
  const bandH = Math.max(1, Math.round(h * 0.14));
  let topBotInk = 0;
  let midInk = 0;
  const midY0 = Math.floor(h * 0.42);
  const midY1 = Math.min(h, midY0 + bandH * 2);
  for (let y = 0; y < bandH; y += 1) {
    for (let x = 0; x < w; x += 1) {
      topBotInk += mask[y * w + x] + mask[(h - 1 - y) * w + x];
    }
  }
  for (let y = midY0; y < midY1; y += 1) {
    for (let x = 0; x < w; x += 1) {
      midInk += mask[y * w + x];
    }
  }
  const terminalRatio = topBotInk / Math.max(1, midInk);
  const strokeContrast = vEdges / Math.max(1, hEdges);
  const isAllCaps =
    trimmed.length >= 4 &&
    trimmed === trimmed.toUpperCase() &&
    /[A-ZĞŞİÖÜÇ]/.test(trimmed);

  if (isMonospace) {
    return {
      fontFamily: isAllCaps && rect.height < 28 ? 'ibm-plex-mono' : 'jetbrains-mono',
      bold,
      italic,
    };
  }

  const textWords = trimmed.split(/\s+/).filter(Boolean);
  const words = segmentInkWords(inkMap, textWords.length);
  const smallCapsDetected =
    isAllCaps &&
    words.length > 0 &&
    words.length === textWords.length &&
    words.some((wb, i) => hasSmallCapsSilhouette(inkMap, wb, textWords[i].length));

  if (smallCapsDetected) {
    return { fontFamily: 'cinzel', bold, italic };
  }

  const looksSerif = terminalRatio > 1.12 && strokeContrast > 1.08;
  if (looksSerif) {
    if (isAllCaps && rect.height >= 26) {
      return { fontFamily: 'cinzel', bold, italic };
    }
    return { fontFamily: 'lora', bold, italic };
  }

  if (isAllCaps && rect.height >= 36) {
    return { fontFamily: 'montserrat', bold, italic };
  }

  return {
    fontFamily: rect.width / Math.max(1, trimmed.length * rect.height) < 0.47 ? 'dm-sans' : 'inter',
    bold,
    italic,
  };
}

export function isLegacyFontAlias(family: FontFamily): boolean {
  return family === 'sans' || family === 'serif' || family === 'mono';
}
