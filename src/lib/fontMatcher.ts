import type { CatalogFontId, FontFamily } from '../types/pdf';
import { FONT_CATALOG } from './fontCatalog';

const MATH_CONTENT_RE =
  /[∀∃∄∈∉∋⊂⊃⊆⊇∪∩∧∨¬⇒⇐⇔⟹⟺→←↔↦∂∇∑∏∫∬∭∮√∛∜∞≈≠≡≤≥≪≫±∓×÷⋅∗∘⊕⊗⊥∥∠ℝℕℤℚℂ₀-₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ]/u;

export function hasMathSymbols(text: string): boolean {
  return MATH_CONTENT_RE.test(text);
}

/**
 * Matches a native PDF font's PostScript / subset name, PDF.js style family,
 * and optional character-width metric ratio to the exact or closest bundled
 * font in Pagery's 60-font studio library.
 */
export function matchPdfFontStyle(
  fontName: string,
  styleFontFamily?: string,
  loadedFontName?: string,
  sampleText = '',
  avgCharWidthRatio?: number,
): { fontFamily: CatalogFontId; bold: boolean; italic: boolean } {
  // Strip 6-letter PDF subset prefix like "ABCDEF+Inter-Bold"
  const cleanLoaded = (loadedFontName ?? '').replace(/^[A-Z]{6}\+/, '');
  const cleanName = fontName.replace(/^[A-Z]{6}\+/, '');
  const combined = `${cleanName} ${styleFontFamily ?? ''} ${cleanLoaded}`.toLowerCase();
  const compact = combined.replace(/[^a-z0-9]/g, '');

  const bold = /bold|black|heavy|semibold|demi|cmbx|700|800|900/.test(combined);
  const italic = /italic|oblique|slant|cmmi|cmti|cmsl/.test(combined);

  // 1. Direct alias match against our 60-font catalog (check longest/specific aliases first)
  let bestAliasMatch: { id: CatalogFontId; score: number } | null = null;
  for (const def of FONT_CATALOG) {
    for (const alias of def.aliases) {
      const aliasCompact = alias.replace(/[^a-z0-9]/g, '');
      if (!aliasCompact) continue;
      if (combined.includes(alias) || compact.includes(aliasCompact)) {
        const score = aliasCompact.length + (def.id === alias ? 10 : 0);
        if (!bestAliasMatch || score > bestAliasMatch.score) {
          bestAliasMatch = { id: def.id, score };
        }
      }
    }
  }

  if (bestAliasMatch) {
    // If a math-symbol PDF font (like CMMI/STIX/Times) has heavy math symbols, prefer STIX Two Math
    if (
      bestAliasMatch.id === 'stix-two-text' &&
      sampleText.length > 0 &&
      hasMathSymbols(sampleText)
    ) {
      return { fontFamily: 'stix-two-math', bold, italic };
    }
    return { fontFamily: bestAliasMatch.id, bold, italic };
  }

  // 2. Generic class detection + character-width metric matching
  const isMono = /mono|courier|consolas|menlo|fixed|typewriter|cmtt/.test(combined);
  const isSerif =
    !isMono &&
    /times|(?<!sans-)serif|georgia|garamond|cambria|palatino|roman|book|antiqua|charter|minion|century|libertine/.test(
      combined,
    );
  const isScript = /script|hand|brush|cursive|callig/.test(combined);

  if (sampleText.length > 0 && hasMathSymbols(sampleText)) {
    return {
      fontFamily: isMono ? 'jetbrains-mono' : isSerif ? 'stix-two-math' : 'noto-sans-math',
      bold,
      italic,
    };
  }

  if (isMono) {
    if (avgCharWidthRatio && avgCharWidthRatio < 0.54) {
      return { fontFamily: 'inconsolata', bold, italic };
    }
    return { fontFamily: 'noto-sans-mono', bold, italic };
  }

  if (isScript) {
    return { fontFamily: 'caveat', bold, italic };
  }

  if (isSerif) {
    if (avgCharWidthRatio && Number.isFinite(avgCharWidthRatio) && avgCharWidthRatio > 0.3 && avgCharWidthRatio < 0.75) {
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
      return { fontFamily: best, bold, italic };
    }
    return { fontFamily: 'noto-serif', bold, italic };
  }

  if (avgCharWidthRatio && Number.isFinite(avgCharWidthRatio) && avgCharWidthRatio > 0.3 && avgCharWidthRatio < 0.75) {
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
    return { fontFamily: best, bold, italic };
  }

  return { fontFamily: 'noto-sans', bold, italic };
}

/**
 * Classifies the visual typeface of a rasterized/OCR text span directly from
 * the rendered PDF page canvas pixels (detecting math expressions, monospace
 * pitch, bold stroke thickness, italic shear slant, and serif terminals).
 */
export function classifyVisualFontFromCanvas(
  canvas: HTMLCanvasElement,
  rect: { x: number; y: number; width: number; height: number },
  text: string,
  scale: { scaleX: number; scaleY: number },
): { fontFamily: CatalogFontId; bold: boolean; italic: boolean } {
  const trimmed = text.trim();
  const isMath = hasMathSymbols(trimmed);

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

  // Estimate border background RGB
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgN = 0;
  for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 16))) {
    const tOff = x * 4;
    const bOff = ((h - 1) * w + x) * 4;
    bgR += img[tOff] + img[bOff];
    bgG += img[tOff + 1] + img[bOff + 1];
    bgB += img[tOff + 2] + img[bOff + 2];
    bgN += 2;
  }
  bgR /= Math.max(1, bgN);
  bgG /= Math.max(1, bgN);
  bgB /= Math.max(1, bgN);

  const mask = new Uint8Array(w * h);
  let maxDist = 0;
  const dists = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4;
    const d = Math.abs(img[o] - bgR) + Math.abs(img[o + 1] - bgG) + Math.abs(img[o + 2] - bgB);
    dists[i] = d;
    if (d > maxDist) maxDist = d;
  }
  const thresh = Math.max(36, maxDist * 0.4);
  let inkCount = 0;
  for (let i = 0; i < w * h; i += 1) {
    if (dists[i] >= thresh) {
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
  const colVar = (shear: number) => {
    const bins = new Float32Array(w + Math.ceil(Math.abs(shear) * h) + 2);
    const offset = shear < 0 ? Math.ceil(-shear * h) : 0;
    for (let y = 0; y < h; y += 1) {
      const shift = Math.round(shear * (h - 1 - y)) + offset;
      const row = y * w;
      for (let x = 0; x < w; x += 1) {
        if (mask[row + x]) bins[x + shift] += 1;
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
  const v0 = colVar(0);
  const vSlant = colVar(-0.2);
  const italic = !isMath && vSlant > v0 * 1.24 && h >= 14;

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

  // 4. Serif vs Sans vs Display heuristics
  // Measure ink density in top/bottom 14% bands (serif feet) vs mid band (40%..60%)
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

  const looksSerif = terminalRatio > 1.18 && strokeContrast > 1.12;
  if (looksSerif) {
    if (isAllCaps && rect.height >= 26) {
      return { fontFamily: 'spectral', bold, italic };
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
