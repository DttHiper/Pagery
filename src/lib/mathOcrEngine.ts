import type { OcrTextBox } from './platform';

export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GlyphTemplate {
  char: string;
  vec: Float32Array;
  aspect: number; // width / height
  norm: number;
}

const GRID_SIZE = 24;
const GRID_LEN = GRID_SIZE * GRID_SIZE;

const TO_SUBSCRIPT: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '−': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
};

const TO_SUPERSCRIPT: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '−': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
};

const MATH_VOCAB = [
  ...'0123456789',
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  ...'abcdefghijklmnopqrstuvwxyz',
  ...'αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩ',
  ...'∀∃∄∈∉⊂⊃⊆⊇∪∩∧∨¬⇒⇐⇔⟹⟺→←↔↦∂∇∑∏∫∮√∞≈≠≡≤≥±×÷⋅⊕⊗⊥∥∠ℝℕℤℚℂ',
  ...'()[]{}|+-=<>:,.;/!',
];

const TEMPLATE_FONTS = [
  '700 44px "JetBrains Mono", "Noto Sans Math", monospace',
  '500 44px "JetBrains Mono", "Noto Sans Math", monospace',
  '400 44px "Noto Sans Math", "STIX Two Math", sans-serif',
  '400 44px "STIX Two Math", "STIX Two Text", serif',
  '400 44px "Noto Sans", sans-serif',
];

let cachedAtlas: GlyphTemplate[] | null = null;

function rasterizeMaskToGrid(
  weights: Float32Array,
  srcW: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
): { vec: Float32Array; norm: number } {
  const vec = new Float32Array(GRID_LEN);
  const safeW = Math.max(1, bw);
  const safeH = Math.max(1, bh);
  for (let gy = 0; gy < GRID_SIZE; gy += 1) {
    const sy0 = y0 + (gy * safeH) / GRID_SIZE;
    const sy1 = y0 + ((gy + 1) * safeH) / GRID_SIZE;
    const iy0 = Math.floor(sy0);
    const iy1 = Math.max(iy0, Math.ceil(sy1) - 1);
    for (let gx = 0; gx < GRID_SIZE; gx += 1) {
      const sx0 = x0 + (gx * safeW) / GRID_SIZE;
      const sx1 = x0 + ((gx + 1) * safeW) / GRID_SIZE;
      const ix0 = Math.floor(sx0);
      const ix1 = Math.max(ix0, Math.ceil(sx1) - 1);
      let sum = 0;
      let cnt = 0;
      for (let y = iy0; y <= iy1; y += 1) {
        const row = y * srcW;
        for (let x = ix0; x <= ix1; x += 1) {
          sum += weights[row + x] ?? 0;
          cnt += 1;
        }
      }
      vec[gy * GRID_SIZE + gx] = cnt > 0 ? sum / cnt : 0;
    }
  }
  let sq = 0;
  for (let i = 0; i < GRID_LEN; i += 1) sq += vec[i] * vec[i];
  return { vec, norm: Math.sqrt(sq) || 1 };
}

function getBrowserGlyphAtlas(): GlyphTemplate[] {
  if (cachedAtlas) return cachedAtlas;
  if (typeof document === 'undefined') return [];

  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const atlas: GlyphTemplate[] = [];
  for (const fontSpec of TEMPLATE_FONTS) {
    ctx.font = fontSpec;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    for (const ch of MATH_VOCAB) {
      ctx.clearRect(0, 0, 96, 96);
      ctx.fillStyle = '#000000';
      ctx.fillText(ch, 16, 68);
      const img = ctx.getImageData(0, 0, 96, 96).data;
      let minX = 96;
      let minY = 96;
      let maxX = -1;
      let maxY = -1;
      const weights = new Float32Array(96 * 96);
      for (let y = 0; y < 96; y += 1) {
        for (let x = 0; x < 96; x += 1) {
          const a = img[(y * 96 + x) * 4 + 3] / 255;
          if (a > 0.08) {
            weights[y * 96 + x] = a;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX < minX || maxY < minY) continue;
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const { vec, norm } = rasterizeMaskToGrid(weights, 96, minX, minY, bw, bh);
      atlas.push({ char: ch, vec, aspect: bw / bh, norm });
    }
  }

  cachedAtlas = atlas;
  return atlas;
}

const OCR_GARBLE_WORD_RE = /^(?:IXn|IXm|IXnk|Xml|xml|Xnk|Xn|Xm|dtux|drux|UXI)$/i;
const COMMON_SHORT_PROSE_RE = /\b(?:For|Let|Fix|and|lim|max|min|all|are|the|with|from|where|since)\b/g;

function countRealProseWords(trimmed: string): number {
  const words = trimmed.match(/[A-Za-zÀ-ÖØ-öø-ÿğşçıİöüĞŞÇÖÜ]{4,}/g) ?? [];
  const longProse = words.filter((w) => !OCR_GARBLE_WORD_RE.test(w)).length;
  const shortProse = (trimmed.match(COMMON_SHORT_PROSE_RE) ?? []).length;
  return longProse + shortProse;
}

/**
 * Returns true when an OS OCR string shows unmistakable garbled math-formula
 * signatures (e.g. "V E > O, E N(E) : V n, I > N -> IXn - Xml <E") while
 * never triggering on clean English or Turkish prose sentences.
 */
export function isGarbledMathOcrText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 4) return false;

  const proseCount = countRealProseWords(trimmed);

  // Classic Vision quantifier / epsilon / absolute-value garbles (actual OCR errors, NOT clean arrows)
  const hasActualGarble =
    /\b[VE]\s*[A-Za-z0-9ε&€]\s*[<>]/.test(trimmed) ||
    /\bV\s+[a-z]\s*[,>]/i.test(trimmed) ||
    /\bN\s*\(\s*[E3ε&€]\s*\)/.test(trimmed) ||
    /[I1[]X[nm]/i.test(trimmed) ||
    /[Xxn][nm]l\b/i.test(trimmed) ||
    /[|I1][a-z]{1,2}\s*-\s*[a-z]{1,2}l\b/i.test(trimmed) ||
    /[<>≤≥=]\s*[&€](?:\b|\/|$)/.test(trimmed) ||
    /[&€]\s*[<>≤≥=+\-/]/.test(trimmed) ||
    /\b2g\b/.test(trimmed) ||
    /\{x\]/.test(trimmed);

  if (hasActualGarble) return true;

  // Clean prose with 2+ real words and no actual garble is NEVER garbled
  if (proseCount >= 2) return false;

  // Pure standalone formula lines (0 prose words) with heavy math operators
  const mathOps = (trimmed.match(/[<>≤≥=≠≈+|→←⇒⟹∀∃∈∉⊂⊆∑∏∫√∞:]/g) ?? []).length;
  const shortTokens = trimmed
    .split(/\s+/)
    .filter((tok) => tok.length >= 1 && tok.length <= 3).length;

  if (proseCount === 0 && mathOps >= 3 && shortTokens >= 4) return true;
  if (proseCount === 0 && mathOps >= 4) return true;

  return false;
}

/**
 * Surgical text-level repair for mixed prose + math OCR lines where OS OCR
 * already recognized English/Turkish words cleanly (e.g. "Cauchy Criterion:",
 * "Condition A holds", "Fix index m:") so we fix only the garbled math tokens
 * without destroying the surrounding prose words.
 */
export function repairMixedMathOcrText(text: string): string {
  let s = text.trim();
  if (!s) return s;

  // 1. Sequence brace garble: {x] -> {xₙ}
  s = s.replace(/\{x\]/g, '{xₙ}');
  s = s.replace(/\{x\}/g, '{xₙ}');

  // 2. Quantifier V before math variable: "V n," / "(V n > N)" / "V ε >"
  s = s.replace(/(^|[(:\s])V(?=\s+[a-zε]\s*[,><])/g, '$1∀');

  // 3. Epsilon garbles (&, €, 2g, < 8 before arrow) in math-operator context
  s = s.replace(/([<>≤≥=+\-]\s*)[&€](?=\s|$|\/|\)|,)/g, '$1ε');
  s = s.replace(/(^|\s)[&€](?=\s*[<>≤≥=+\-/])/g, '$1ε');
  s = s.replace(/<\s*2g\b/g, '< 2ε');
  s = s.replace(/(<\s*)8(\s*(?:→|⟹|⇒|⇔))/g, '$1ε$2');

  // 4. Absolute-value pipe + subscripted sequence terms: Ixn, IXn, 1xn, [Xn, Xml, xml, al, la
  s = s.replace(/(^|[\s:(+≤≥=<>])[I1[][Xx]n\b/g, '$1|xₙ');
  s = s.replace(/(^|[\s:(+≤≥=<>])[I1[][Xx]m\b/g, '$1|xₘ');
  s = s.replace(/(^|[\s:(+≤≥=<>])[I1[][Xx]nk\b/g, '$1|xₙₖ');
  s = s.replace(/(^|[\s:(+≤≥=<>])[I1]n\b(?=\s*-\s*[Xx]nk)/g, '$1|xₙ');
  s = s.replace(/\b[Xx]ml\b/g, 'xₘ|');
  s = s.replace(/\b[Xx]nl\b/g, 'xₙ|');
  s = s.replace(/\bal\b(?=\s*(?:[<>≤≥=+]|$))/g, 'a|');
  s = s.replace(/\bla\b(?=\s*-)/g, '|a');
  s = s.replace(/\b[Xx]nk\b/g, 'xₙₖ');
  s = s.replace(/\b[Xx]n\b/g, 'xₙ');
  s = s.replace(/\b[Xx]m\b/g, 'xₘ');
  s = s.replace(/\bnk\b(?=\s*[><=])/g, 'nₖ');
  s = s.replace(/\bLim\b(?=\s+x)/g, 'lim');

  // 5. Clean spacing inside absolute value bars and missing closing pipes
  s = s.replace(/\|\s+\(/g, '|(');
  s = s.replace(/\)\s+\|/g, ')|');
  s = s.replace(/(\|[a-z][ₙₘₖₐ-ₓ]*(?:\s*-\s*[a-z][ₙₘₖₐ-ₓ]*)+)(\s*[<>≤≥=+])/g, '$1|$2');

  // 6. Trailing checkmark garbled as 'v': "holds v" / "= a v"
  s = s.replace(/(holds|=\s*a)\s+v$/i, '$1 ✓');

  // 7. Clean spacing around arrows when smashed together (e.g. "B→A:")
  s = s.replace(/([A-Z])\s*→\s*([A-Z])/g, '$1 ⟹ $2');

  return s.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Detects horizontal text and equation lines on a rendered page RGBA buffer
 * using local 16x16 background contrast estimation, border/divider suppression,
 * and horizontal ink-band grouping. Works identically on white, tinted cards,
 * and dark-background slides.
 */
export function detectVisualTextLinesFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): NormalizedBox[] {
  if (width < 32 || height < 32) return [];

  // Downsample to <= 1200px wide for fast (<10ms) line discovery
  const scale = width > 1200 ? 1200 / width : 1;
  const dw = Math.max(32, Math.floor(width * scale));
  const dh = Math.max(32, Math.floor(height * scale));

  const rgb = new Uint8Array(dw * dh * 3);
  for (let y = 0; y < dh; y += 1) {
    const sy = Math.min(height - 1, Math.floor(y / scale));
    for (let x = 0; x < dw; x += 1) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const src = (sy * width + sx) * 4;
      const dst = (y * dw + x) * 3;
      rgb[dst] = data[src];
      rgb[dst + 1] = data[src + 1];
      rgb[dst + 2] = data[src + 2];
    }
  }

  // Estimate local background RGB per 64x64 tile using median (always majority background even over bold headings)
  const tile = 64;
  const txCount = Math.ceil(dw / tile);
  const tyCount = Math.ceil(dh / tile);
  const bgR = new Uint8Array(txCount * tyCount);
  const bgG = new Uint8Array(txCount * tyCount);
  const bgB = new Uint8Array(txCount * tyCount);

  for (let ty = 0; ty < tyCount; ty += 1) {
    const y0 = ty * tile;
    const y1 = Math.min(dh, y0 + tile);
    for (let tx = 0; tx < txCount; tx += 1) {
      const x0 = tx * tile;
      const x1 = Math.min(dw, x0 + tile);
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      for (let y = y0; y < y1; y += 4) {
        for (let x = x0; x < x1; x += 4) {
          const o = (y * dw + x) * 3;
          rs.push(rgb[o]);
          gs.push(rgb[o + 1]);
          bs.push(rgb[o + 2]);
        }
      }
      rs.sort((a, b) => a - b);
      gs.sort((a, b) => a - b);
      bs.sort((a, b) => a - b);
      const mid = Math.floor(rs.length / 2);
      const idx = ty * txCount + tx;
      bgR[idx] = rs[mid] ?? 255;
      bgG[idx] = gs[mid] ?? 255;
      bgB[idx] = bs[mid] ?? 255;
    }
  }

  // Build foreground binary mask
  const fg = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const ty = Math.min(tyCount - 1, Math.floor(y / tile));
    for (let x = 0; x < dw; x += 1) {
      const tx = Math.min(txCount - 1, Math.floor(x / tile));
      const tidx = ty * txCount + tx;
      const o = (y * dw + x) * 3;
      const dist =
        Math.abs(rgb[o] - bgR[tidx]) +
        Math.abs(rgb[o + 1] - bgG[tidx]) +
        Math.abs(rgb[o + 2] - bgB[tidx]);
      if (dist > 45) {
        fg[y * dw + x] = 1;
      }
    }
  }

  // Suppress long thin horizontal & vertical lines (card borders, rules, boxes)
  const maxRuleW = Math.floor(dw * 0.22);
  for (let y = 0; y < dh; y += 1) {
    let run = 0;
    const row = y * dw;
    for (let x = 0; x <= dw; x += 1) {
      if (x < dw && fg[row + x]) {
        run += 1;
      } else {
        if (run >= maxRuleW) {
          for (let k = x - run; k < x; k += 1) fg[row + k] = 0;
        }
        run = 0;
      }
    }
  }
  const maxRuleH = Math.floor(dh * 0.16);
  for (let x = 0; x < dw; x += 1) {
    let run = 0;
    for (let y = 0; y <= dh; y += 1) {
      if (y < dh && fg[y * dw + x]) {
        run += 1;
      } else {
        if (run >= maxRuleH) {
          for (let k = y - run; k < y; k += 1) fg[k * dw + x] = 0;
        }
        run = 0;
      }
    }
  }

  // Horizontally dilate ink to connect words/symbols along each text line
  const dilateX = Math.max(10, Math.round(dw * 0.016));
  const dilated = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const row = y * dw;
    let countdown = 0;
    for (let x = 0; x < dw; x += 1) {
      if (fg[row + x]) countdown = dilateX;
      if (countdown > 0) {
        dilated[row + x] = 1;
        countdown -= 1;
      }
    }
    countdown = 0;
    for (let x = dw - 1; x >= 0; x -= 1) {
      if (fg[row + x]) countdown = dilateX;
      if (countdown > 0) {
        dilated[row + x] = 1;
        countdown -= 1;
      }
    }
  }

  // Connected components on dilated mask (4-connected BFS)
  const visited = new Uint8Array(dw * dh);
  const queue = new Int32Array(dw * dh);
  const boxes: NormalizedBox[] = [];

  for (let y = 0; y < dh; y += 1) {
    for (let x = 0; x < dw; x += 1) {
      const start = y * dw + x;
      if (!dilated[start] || visited[start]) continue;
      visited[start] = 1;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;

      while (head < tail) {
        const cur = queue[head++];
        const cy = Math.floor(cur / dw);
        const cx = cur - cy * dw;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (cx > 0 && dilated[cur - 1] && !visited[cur - 1]) {
          visited[cur - 1] = 1;
          queue[tail++] = cur - 1;
        }
        if (cx + 1 < dw && dilated[cur + 1] && !visited[cur + 1]) {
          visited[cur + 1] = 1;
          queue[tail++] = cur + 1;
        }
        if (cy > 0 && dilated[cur - dw] && !visited[cur - dw]) {
          visited[cur - dw] = 1;
          queue[tail++] = cur - dw;
        }
        if (cy + 1 < dh && dilated[cur + dw] && !visited[cur + dw]) {
          visited[cur + dw] = 1;
          queue[tail++] = cur + dw;
        }
      }

      // Shrink dilated box back to actual tight fg pixels
      let tMinX = maxX;
      let tMaxX = minX;
      let tMinY = maxY;
      let tMaxY = minY;
      let inkPx = 0;
      for (let py = minY; py <= maxY; py += 1) {
        const row = py * dw;
        for (let px = minX; px <= maxX; px += 1) {
          if (fg[row + px]) {
            inkPx += 1;
            if (px < tMinX) tMinX = px;
            if (px > tMaxX) tMaxX = px;
            if (py < tMinY) tMinY = py;
            if (py > tMaxY) tMaxY = py;
          }
        }
      }
      if (inkPx < 16 || tMaxX <= tMinX || tMaxY <= tMinY) continue;
      const bw = tMaxX - tMinX + 1;
      const bh = tMaxY - tMinY + 1;
      if (bh < 5 || bh > Math.min(110, dh * 0.14)) continue;
      if (bw < bh * 1.4) continue;
      const fill = inkPx / (bw * bh);
      if (fill < 0.03 || fill > 0.65) continue;

      // Count distinct character column segments
      let charSegs = 0;
      let inCol = false;
      for (let px = tMinX; px <= tMaxX; px += 1) {
        let hasInk = false;
        for (let py = tMinY; py <= tMaxY; py += 1) {
          if (fg[py * dw + px]) {
            hasInk = true;
            break;
          }
        }
        if (hasInk && !inCol) {
          inCol = true;
          charSegs += 1;
        } else if (!hasInk && inCol) {
          inCol = false;
        }
      }
      if (charSegs < 3) continue;

      boxes.push({
        x: Math.max(0, (tMinX - 2) / dw),
        y: Math.max(0, (tMinY - 2) / dh),
        width: Math.min(1 - Math.max(0, (tMinX - 2) / dw), (bw + 4) / dw),
        height: Math.min(1 - Math.max(0, (tMinY - 2) / dh), (bh + 4) / dh),
      });
    }
  }

  return boxes;
}

interface SegmentedGlyph {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  inkCount: number;
  subComponents: number;
  holes: number;
  topWidthRatio: number;
  botWidthRatio: number;
  leftInkRatio: number;
  rightInkRatio: number;
  hPeaksMid: number;
  vStemsMid: number;
}

function countEnclosedHoles(
  bin: Uint8Array,
  srcW: number,
  x0: number,
  y0: number,
  bw: number,
  bh: number,
): number {
  // Pad by 1 pixel of 0 around the glyph and flood-fill exterior background
  const pw = bw + 2;
  const ph = bh + 2;
  const grid = new Uint8Array(pw * ph);
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      grid[(y + 1) * pw + (x + 1)] = bin[(y0 + y) * srcW + (x0 + x)];
    }
  }

  const visited = new Uint8Array(pw * ph);
  const q = new Int32Array(pw * ph);
  const flood = (start: number) => {
    let head = 0;
    let tail = 0;
    visited[start] = 1;
    q[tail++] = start;
    let size = 0;
    while (head < tail) {
      const cur = q[head++];
      size += 1;
      const cy = Math.floor(cur / pw);
      const cx = cur - cy * pw;
      if (cx > 0 && !grid[cur - 1] && !visited[cur - 1]) {
        visited[cur - 1] = 1;
        q[tail++] = cur - 1;
      }
      if (cx + 1 < pw && !grid[cur + 1] && !visited[cur + 1]) {
        visited[cur + 1] = 1;
        q[tail++] = cur + 1;
      }
      if (cy > 0 && !grid[cur - pw] && !visited[cur - pw]) {
        visited[cur - pw] = 1;
        q[tail++] = cur - pw;
      }
      if (cy + 1 < ph && !grid[cur + pw] && !visited[cur + pw]) {
        visited[cur + pw] = 1;
        q[tail++] = cur + pw;
      }
    }
    return size;
  };

  // Flood exterior from (0, 0)
  flood(0);

  // Remaining unvisited 0-regions with area >= 3px are enclosed holes
  let holes = 0;
  for (let i = 0; i < pw * ph; i += 1) {
    if (!grid[i] && !visited[i]) {
      const sz = flood(i);
      if (sz >= Math.max(2, Math.floor(bw * bh * 0.015))) {
        holes += 1;
      }
    }
  }
  return holes;
}

function analyzeGlyphFeatures(
  bin: Uint8Array,
  srcW: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  subComponents: number,
): SegmentedGlyph {
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  let inkCount = 0;
  let leftInk = 0;
  let rightInk = 0;
  const qW = Math.max(1, Math.floor(w * 0.35));
  const topY1 = y0 + Math.max(1, Math.floor(h * 0.28));
  const botY0 = y1 - Math.max(1, Math.floor(h * 0.28));
  let topMinX = x1;
  let topMaxX = x0;
  let botMinX = x1;
  let botMaxX = x0;

  for (let y = y0; y <= y1; y += 1) {
    const row = y * srcW;
    for (let x = x0; x <= x1; x += 1) {
      if (!bin[row + x]) continue;
      inkCount += 1;
      if (x - x0 < qW) leftInk += 1;
      if (x1 - x < qW) rightInk += 1;
      if (y <= topY1) {
        if (x < topMinX) topMinX = x;
        if (x > topMaxX) topMaxX = x;
      }
      if (y >= botY0) {
        if (x < botMinX) botMinX = x;
        if (x > botMaxX) botMaxX = x;
      }
    }
  }

  // Count horizontal transitions down the vertical midline
  const midX = x0 + Math.floor(w / 2);
  let hPeaksMid = 0;
  let inStroke = false;
  for (let y = y0; y <= y1; y += 1) {
    const on =
      bin[y * srcW + midX] ||
      (midX > x0 && bin[y * srcW + midX - 1]) ||
      (midX < x1 && bin[y * srcW + midX + 1]);
    if (on && !inStroke) {
      inStroke = true;
      hPeaksMid += 1;
    } else if (!on && inStroke) {
      inStroke = false;
    }
  }

  // Count vertical stems across the horizontal midline
  const midY = y0 + Math.floor(h * 0.55);
  let vStemsMid = 0;
  inStroke = false;
  for (let x = x0; x <= x1; x += 1) {
    const on =
      bin[midY * srcW + x] ||
      (midY > y0 && bin[(midY - 1) * srcW + x]) ||
      (midY < y1 && bin[(midY + 1) * srcW + x]);
    if (on && !inStroke) {
      inStroke = true;
      vStemsMid += 1;
    } else if (!on && inStroke) {
      inStroke = false;
    }
  }

  const holes = countEnclosedHoles(bin, srcW, x0, y0, w, h);
  const topWidthRatio = topMaxX >= topMinX ? (topMaxX - topMinX + 1) / w : 0;
  const botWidthRatio = botMaxX >= botMinX ? (botMaxX - botMinX + 1) / w : 0;
  const denom = Math.max(1, inkCount);

  return {
    x0,
    y0,
    x1,
    y1,
    w,
    h,
    inkCount,
    subComponents,
    holes,
    topWidthRatio,
    botWidthRatio,
    leftInkRatio: leftInk / denom,
    rightInkRatio: rightInk / denom,
    hPeaksMid,
    vStemsMid,
  };
}

function classifyByTopologyAndTemplates(
  g: SegmentedGlyph,
  weights: Float32Array,
  bin: Uint8Array,
  srcW: number,
  capTop: number,
  xTop: number,
  baseline: number,
  capH: number,
  atlas: ReadonlyArray<GlyphTemplate>,
  isSubscript: boolean,
  prevChar: string,
): string {
  const aspect = g.w / Math.max(1, g.h);
  const relH = g.h / Math.max(1, capH);
  const midY = (g.y0 + g.y1) / 2;

  // 1. Deterministic punctuation & structural operators (when not in subscript mode)
  if (!isSubscript) {
    // Colon ':' (2 vertically stacked dots)
    if (g.subComponents === 2 && g.w <= capH * 0.34 && relH >= 0.35 && relH <= 0.85) {
      if (g.y1 > baseline + capH * 0.08) return ';';
      return ':';
    }
    // Single period / comma
    if (g.w <= capH * 0.32 && relH <= 0.38 && g.y0 >= xTop + capH * 0.15) {
      return g.y1 > baseline + capH * 0.07 || g.h > g.w * 1.25 ? ',' : '.';
    }
    // Minus sign '-' (single wide horizontal bar centered vertically)
    if (
      g.subComponents === 1 &&
      aspect >= 1.8 &&
      relH <= 0.24 &&
      midY >= capTop + capH * 0.25 &&
      midY <= baseline - capH * 0.15
    ) {
      return '-';
    }
    // Equals '=' (2 stacked horizontal bars)
    if (g.subComponents === 2 && aspect >= 0.95 && relH <= 0.55 && g.hPeaksMid === 2) {
      return '=';
    }
    // Triple bar '≡'
    if (g.subComponents === 3 && aspect >= 0.85 && relH <= 0.65 && g.hPeaksMid === 3) {
      return '≡';
    }
    // Tall vertical pipe '|' (thin, single vertical stroke)
    if (
      g.subComponents === 1 &&
      aspect <= 0.24 &&
      relH >= 0.9 &&
      g.hPeaksMid === 1 &&
      g.vStemsMid === 1 &&
      g.y1 >= baseline + capH * 0.03
    ) {
      return '|';
    }
    // Long double-shaft right arrow '⟹' / '⇒' / '→'
    if (aspect >= 1.45 && relH >= 0.28 && relH <= 0.82 && g.w >= capH * 0.72) {
      // Check left half horizontal transitions to distinguish double-shaft (⟹) vs single-shaft (→)
      const qx = g.x0 + Math.floor(g.w * 0.28);
      let leftBars = 0;
      let inBar = false;
      for (let y = g.y0; y <= g.y1; y += 1) {
        const on = bin[y * srcW + qx];
        if (on && !inBar) {
          inBar = true;
          leftBars += 1;
        } else if (!on && inBar) {
          inBar = false;
        }
      }
      if (leftBars >= 2) return '⟹';
      return '→';
    }
    // Parentheses '(' and ')' — exclude curly braces '{' and '}' which protrude sharply at exact mid-Y
    if (g.subComponents === 1 && aspect >= 0.2 && aspect <= 0.46 && relH >= 0.88 && g.holes === 0) {
      // Compute mean X in middle third vs top/bottom thirds
      let midSumX = 0;
      let midCnt = 0;
      let endSumX = 0;
      let endCnt = 0;
      let centerExtremeX = 0;
      let centerCnt = 0;
      const t1 = g.y0 + Math.floor(g.h * 0.3);
      const t2 = g.y0 + Math.floor(g.h * 0.7);
      const c1 = g.y0 + Math.floor(g.h * 0.44);
      const c2 = g.y0 + Math.floor(g.h * 0.56);
      for (let y = g.y0; y <= g.y1; y += 1) {
        const row = y * srcW;
        for (let x = g.x0; x <= g.x1; x += 1) {
          if (!bin[row + x]) continue;
          if (y >= c1 && y <= c2) {
            centerExtremeX += x;
            centerCnt += 1;
          }
          if (y >= t1 && y <= t2) {
            midSumX += x;
            midCnt += 1;
          } else {
            endSumX += x;
            endCnt += 1;
          }
        }
      }
      if (midCnt > 0 && endCnt > 0) {
        const midAvg = midSumX / midCnt;
        const endAvg = endSumX / endCnt;
        const diff = midAvg - endAvg;
        const centerAvg = centerCnt > 0 ? centerExtremeX / centerCnt : midAvg;
        // Curly braces have a sharp central cusp that pulls centerAvg far past midAvg
        const isBraceCusp = Math.abs(centerAvg - midAvg) > g.w * 0.14;
        if (!isBraceCusp) {
          if (diff < -g.w * 0.15) return '(';
          if (diff > g.w * 0.15) return ')';
        }
      }
    }
  }

  // 2. Topological invariants for high-confusion math symbols
  if (!isSubscript && g.subComponents === 1) {
    // '<' vs '>' (zero holes, chevron apex on left vs right)
    if (g.holes === 0 && relH >= 0.4 && relH <= 0.85 && aspect >= 0.45 && aspect <= 1.25) {
      const leftX = g.x0 + Math.max(0, Math.floor(g.w * 0.2));
      const rightX = g.x1 - Math.max(0, Math.floor(g.w * 0.2));
      const countSegmentsAtX = (colX: number) => {
        let segs = 0;
        let on = false;
        for (let y = g.y0; y <= g.y1; y += 1) {
          const px = bin[y * srcW + colX];
          if (px && !on) {
            on = true;
            segs += 1;
          } else if (!px && on) {
            on = false;
          }
        }
        return segs;
      };
      const lSegs = countSegmentsAtX(leftX);
      const rSegs = countSegmentsAtX(rightX);
      if (lSegs === 1 && rSegs === 2 && g.hPeaksMid === 2 && g.rightInkRatio < 0.52) {
        return '<';
      }
      if (rSegs === 1 && lSegs === 2 && g.hPeaksMid === 2 && g.leftInkRatio < 0.52) {
        return '>';
      }
    }

    // '∀' (full cap-height, 1 enclosed hole, wider at top than bottom)
    if (
      relH >= 0.8 &&
      g.holes === 1 &&
      g.topWidthRatio > g.botWidthRatio * 1.3 &&
      g.topWidthRatio >= 0.72
    ) {
      return '∀';
    }

    // '∃' (full cap-height, 0 holes, vertical spine strongly on RIGHT, 3 horizontal prongs)
    if (
      relH >= 0.78 &&
      g.holes === 0 &&
      g.rightInkRatio > g.leftInkRatio * 1.45 &&
      g.hPeaksMid === 3
    ) {
      return '∃';
    }

    // 'ε' (x-height, 0 holes, open to right, 3 horizontal bars/curves)
    if (
      relH >= 0.45 &&
      relH <= 0.74 &&
      g.holes === 0 &&
      g.leftInkRatio > g.rightInkRatio * 1.2 &&
      g.hPeaksMid === 3 &&
      aspect >= 0.55 &&
      aspect <= 1.15
    ) {
      return 'ε';
    }
  }

  // '+' cross (works in both main line and subscript 'xₙ₊ₚ')
  if (g.subComponents === 1 && g.holes === 0 && aspect >= 0.65 && aspect <= 1.35) {
    const qx0 = g.x0 + Math.floor(g.w * 0.18);
    const qx1 = g.x1 - Math.floor(g.w * 0.18);
    const qy0 = g.y0 + Math.floor(g.h * 0.18);
    const qy1 = g.y1 - Math.floor(g.h * 0.18);
    const cornersEmpty =
      !bin[qy0 * srcW + qx0] &&
      !bin[qy0 * srcW + qx1] &&
      !bin[qy1 * srcW + qx0] &&
      !bin[qy1 * srcW + qx1];
    const centerOn = bin[(g.y0 + Math.floor(g.h / 2)) * srcW + (g.x0 + Math.floor(g.w / 2))];
    if (cornersEmpty && centerOn && g.hPeaksMid === 1 && g.vStemsMid === 1) {
      return '+';
    }
  }

  // 3. Multi-font 24x24 template cosine matching
  if (atlas.length > 0) {
    const { vec, norm } = rasterizeMaskToGrid(weights, srcW, g.x0, g.y0, g.w, g.h);
    let bestChar = '';
    let bestScore = -Infinity;

    for (let t = 0; t < atlas.length; t += 1) {
      const tpl = atlas[t];
      if (isSubscript && !(tpl.char in TO_SUBSCRIPT)) continue;

      // Filter impossible aspect mismatches
      const aspectRatio = Math.max(aspect, tpl.aspect) / Math.max(0.05, Math.min(aspect, tpl.aspect));
      if (aspectRatio > 1.75) continue;

      let dot = 0;
      const tv = tpl.vec;
      for (let i = 0; i < GRID_LEN; i += 1) {
        dot += vec[i] * tv[i];
      }
      let score = dot / (norm * tpl.norm);

      // Penalize aspect mismatch smoothly
      score -= (aspectRatio - 1) * 0.12;

      // Contextual height & vertical-zone priors when not subscript
      if (!isSubscript) {
        const isDescender = /^[gjpqy]$/.test(tpl.char);
        const isAscender = /^[bdfhklt]$/.test(tpl.char);
        const isXHeightLower =
          /^[a-zαβγδεζηθικλμνξπρστυφχψω]$/.test(tpl.char) && !isAscender && !isDescender;
        const isUpper = /^[A-Z0-9∀∃∑∏∫ΓΔΘΛΞΠΣΦΨΩ]$/.test(tpl.char);
        const hasVisualDescender = g.y1 > baseline + capH * 0.14;
        const startsBelowCap = g.y0 > capTop + capH * 0.15;

        if (isXHeightLower && relH > 0.82) score -= 0.14;
        if (isUpper && relH < 0.72) score -= 0.14;
        // Descender letters (p, q, g, j, y) sit well below baseline and start at x-height
        if (hasVisualDescender && startsBelowCap) {
          if (isDescender) score += 0.14;
          if (isUpper) score -= 0.18;
        } else if (!hasVisualDescender && isDescender) {
          score -= 0.1;
        }
        // X-height letters (e.g. 'x' vs 'X', 'c' vs 'C', 'n', 'm') start visibly below capTop
        if (startsBelowCap && !isAscender) {
          if (isUpper) score -= 0.12;
          if (isXHeightLower) score += 0.06;
        } else if (!startsBelowCap && !hasVisualDescender && isXHeightLower) {
          score -= 0.08;
        }
        // Prefer Latin 'x', 'n', 'o', 'v', 'k' over visually identical Greek confusables ('χ', 'ν', 'ο', 'υ', 'κ')
        if (/^[χκνουιρ]$/.test(tpl.char)) {
          score -= 0.05;
        }
        // 'm' vs 'n' vertical stem disambiguation
        if (tpl.char === 'm' && g.vStemsMid === 3) score += 0.08;
        if (tpl.char === 'n' && g.vStemsMid === 2) score += 0.06;
        if (tpl.char === 'm' && g.vStemsMid < 3) score -= 0.1;
        // '0' vs 'O' numeric context prior (after >, <, =, + , -)
        if (tpl.char === '0' && /[><=+\-,]/.test(prevChar)) score += 0.08;
        if (tpl.char === 'O' && /[><=+\-,]/.test(prevChar)) score -= 0.08;
        // Prevent 'V'/'A' overriding '∀' or 'E' overriding '∃'
        if (tpl.char === '∀' && g.holes === 1 && g.topWidthRatio > g.botWidthRatio) score += 0.12;
        if (tpl.char === '∃' && g.rightInkRatio > g.leftInkRatio * 1.3) score += 0.12;
        if (tpl.char === 'ε' && g.holes === 0 && g.leftInkRatio > g.rightInkRatio) score += 0.1;
      }

      if (score > bestScore) {
        bestScore = score;
        bestChar = tpl.char;
      }
    }

    if (bestChar && bestScore > 0.42) {
      return bestChar;
    }
  }

  // Fallback stem/hole heuristics (for headless unit tests without DOM fonts)
  if (g.vStemsMid === 3 && relH < 0.75) return 'm';
  if (g.vStemsMid === 2 && relH < 0.75 && g.holes === 0) return 'n';
  if (g.holes === 1 && relH >= 0.75 && /[><=+\-,]/.test(prevChar)) return '0';
  return '?';
}

/**
 * Recognizes a mathematical formula line directly from an RGBA pixel strip
 * using adaptive foreground segmentation, multi-part glyph merging, topological
 * invariants, multi-font template matching, and subscript/superscript elevation.
 */
export function recognizeMathLineFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  customAtlas?: ReadonlyArray<GlyphTemplate>,
): string {
  if (width < 8 || height < 8) return '';

  // Estimate border background RGB using median (robust on dark cards & tinted panels)
  const bgRs: number[] = [];
  const bgGs: number[] = [];
  const bgBs: number[] = [];
  const stepX = Math.max(1, Math.floor(width / 24));
  for (let x = 0; x < width; x += stepX) {
    const t = x * 4;
    const b = ((height - 1) * width + x) * 4;
    bgRs.push(data[t], data[b]);
    bgGs.push(data[t + 1], data[b + 1]);
    bgBs.push(data[t + 2], data[b + 2]);
  }
  bgRs.sort((a, b) => a - b);
  bgGs.sort((a, b) => a - b);
  bgBs.sort((a, b) => a - b);
  const bgMid = Math.floor(bgRs.length / 2);
  const bgR = bgRs[bgMid] ?? 255;
  const bgG = bgGs[bgMid] ?? 255;
  const bgB = bgBs[bgMid] ?? 255;

  const dists = new Float32Array(width * height);
  let maxDist = 0;
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    const d =
      Math.abs(data[o] - bgR) + Math.abs(data[o + 1] - bgG) + Math.abs(data[o + 2] - bgB);
    dists[i] = d;
    if (d > maxDist) maxDist = d;
  }
  if (maxDist < 36) return '';

  const noiseFloor = Math.min(28, maxDist * 0.14);
  const splitThresh = Math.max(36, maxDist * 0.42);
  const weights = new Float32Array(width * height);
  const bin = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i += 1) {
    const w = (dists[i] - noiseFloor) / Math.max(1, maxDist - noiseFloor);
    weights[i] = w <= 0 ? 0 : w >= 1 ? 1 : w;
    if (dists[i] >= splitThresh) bin[i] = 1;
  }

  // Extract 8-connected components
  const visited = new Uint8Array(width * height);
  const q = new Int32Array(width * height);
  interface RawComp {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    area: number;
    subCount: number;
  }
  const comps: RawComp[] = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = y * width + x;
      if (!bin[start] || visited[start]) continue;
      visited[start] = 1;
      let head = 0;
      let tail = 0;
      q[tail++] = start;
      let x0 = x;
      let x1 = x;
      let y0 = y;
      let y1 = y;

      while (head < tail) {
        const cur = q[head++];
        const cy = Math.floor(cur / width);
        const cx = cur - cy * width;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;

        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = cy + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= width) continue;
            const nIdx = ny * width + nx;
            if (bin[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              q[tail++] = nIdx;
            }
          }
        }
      }

      if (tail >= 3) {
        comps.push({ x0, y0, x1, y1, area: tail, subCount: 1 });
      }
    }
  }

  if (comps.length === 0) return '';

  // Sort left-to-right and merge vertically stacked parts (=, :, ;, ≤, ≥, ±, i, j, ÷)
  comps.sort((a, b) => a.x0 - b.x0);
  const merged: RawComp[] = [];
  for (const c of comps) {
    let attached = false;
    for (let i = merged.length - 1; i >= Math.max(0, merged.length - 4); i -= 1) {
      const m = merged[i];
      const ox0 = Math.max(m.x0, c.x0);
      const ox1 = Math.min(m.x1, c.x1);
      const overlapW = ox1 - ox0 + 1;
      const minW = Math.min(m.x1 - m.x0 + 1, c.x1 - c.x0 + 1);
      if (overlapW >= Math.max(1, minW * 0.45)) {
        m.x0 = Math.min(m.x0, c.x0);
        m.y0 = Math.min(m.y0, c.y0);
        m.x1 = Math.max(m.x1, c.x1);
        m.y1 = Math.max(m.y1, c.y1);
        m.area += c.area;
        m.subCount += c.subCount;
        attached = true;
        break;
      }
    }
    if (!attached) {
      merged.push({ ...c });
    }
  }

  merged.sort((a, b) => a.x0 - b.x0);

  // Estimate capTop, xTop, and baseline from component vertical metrics
  const heights = merged.map((c) => c.y1 - c.y0 + 1).sort((a, b) => a - b);
  const p75Height = heights[Math.min(heights.length - 1, Math.floor(heights.length * 0.78))];
  const tallComps = merged.filter((c) => c.y1 - c.y0 + 1 >= p75Height * 0.72);
  const tops = tallComps.map((c) => c.y0).sort((a, b) => a - b);
  const bottoms = tallComps.map((c) => c.y1).sort((a, b) => a - b);

  const capTop = tops[Math.floor(tops.length * 0.35)] ?? 0;
  // Median bottom of regular tall glyphs (pipes '|' are slightly lower, so 55th percentile tracks baseline)
  const baseline = bottoms[Math.floor(bottoms.length * 0.55)] ?? height - 1;
  const capH = Math.max(8, baseline - capTop);
  const xTop = baseline - capH * 0.55;

  const atlas = customAtlas ?? getBrowserGlyphAtlas();
  const glyphs = merged.map((c) =>
    analyzeGlyphFeatures(bin, width, c.x0, c.y0, c.x1, c.y1, c.subCount),
  );

  // Classify each glyph and reconstruct spacing + subscript/superscript tiers
  let out = '';
  let prevGlyph: SegmentedGlyph | null = null;
  let prevChar = '';
  let inSubscriptRun = false;

  for (let i = 0; i < glyphs.length; i += 1) {
    const g = glyphs[i];
    const gap = prevGlyph ? g.x0 - prevGlyph.x1 : 0;

    // Detect subscript tier: small glyph sitting low (below baseline) after a variable or ongoing subscript.
    // Descender subscripts (e.g. 'p' in xₙ₊ₚ) extend lower so allow up to 0.78*capH while in a subscript run.
    const canStartSub =
      prevGlyph !== null &&
      gap < capH * (inSubscriptRun ? 0.36 : 0.32) &&
      (/[A-Za-zα-ωΑ-Ω)]/.test(prevChar) || inSubscriptRun);
    const maxSubH = inSubscriptRun ? capH * 0.78 : capH * 0.65;
    const isSubPos =
      g.h < maxSubH &&
      g.y1 > baseline + capH * 0.05 &&
      g.y0 > xTop + capH * 0.06;
    const isSubscript = canStartSub && isSubPos;

    // Detect superscript tier
    const canStartSup =
      prevGlyph !== null &&
      !isSubscript &&
      gap < capH * 0.32 &&
      /[A-Za-z0-9)]/.test(prevChar);
    const isSupPos =
      g.h < capH * 0.58 &&
      g.y1 < baseline - capH * 0.32;
    const isSuperscript = canStartSup && isSupPos;

    if (!isSubscript) {
      inSubscriptRun = false;
    }

    const rawChar = classifyByTopologyAndTemplates(
      g,
      weights,
      bin,
      width,
      capTop,
      xTop,
      baseline,
      capH,
      atlas,
      isSubscript,
      prevChar,
    );

    // Merge adjacent '=' + '>' into '⟹' and '-' + '>' into '→'
    if (!isSubscript && !isSuperscript && rawChar === '>' && prevChar === '=' && gap < capH * 0.25) {
      out = out.slice(0, -1) + '⟹';
      prevGlyph = g;
      prevChar = '⟹';
      continue;
    }
    if (!isSubscript && !isSuperscript && rawChar === '>' && prevChar === '-' && gap < capH * 0.25) {
      out = out.slice(0, -1) + '→';
      prevGlyph = g;
      prevChar = '→';
      continue;
    }

    let finalChar = rawChar;
    if (isSubscript && rawChar in TO_SUBSCRIPT) {
      finalChar = TO_SUBSCRIPT[rawChar];
      inSubscriptRun = true;
    } else if (isSuperscript && rawChar in TO_SUPERSCRIPT) {
      finalChar = TO_SUPERSCRIPT[rawChar];
    }

    if (prevGlyph && !isSubscript && !isSuperscript) {
      const tightPair =
        finalChar === ',' ||
        finalChar === '.' ||
        finalChar === ';' ||
        finalChar === ')' ||
        prevChar === '(' ||
        (prevChar === 'N' && finalChar === '(') ||
        (prevChar === '|' && /[A-Za-z0-9α-ωΑ-Ω]/.test(finalChar)) ||
        (finalChar === '|' && /[A-Za-z0-9\u2070-\u209F\u1D62-\u1D6A]/.test(prevChar));
      if (!tightPair && gap > capH * 0.28) {
        out += ' ';
      }
    }

    out += finalChar;
    prevGlyph = g;
    prevChar = finalChar;
  }

  return out.replace(/\s{2,}/g, ' ').trim();
}

export function recognizeMathLineFromCanvas(
  canvas: HTMLCanvasElement,
  box: NormalizedBox,
): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return '';

  const padX = Math.max(4, Math.round(canvas.width * 0.004));
  const padY = Math.max(4, Math.round(canvas.height * 0.004));
  const x0 = Math.max(0, Math.floor(box.x * canvas.width) - padX);
  const y0 = Math.max(0, Math.floor(box.y * canvas.height) - padY);
  const x1 = Math.min(canvas.width, Math.ceil((box.x + box.width) * canvas.width) + padX);
  const y1 = Math.min(canvas.height, Math.ceil((box.y + box.height) * canvas.height) + padY);
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 8 || h < 8) return '';

  // Upscale small lines to ~64px tall for crisp glyph segmentation
  const targetH = h < 56 ? Math.min(96, Math.round(h * 2)) : h;
  if (targetH > h) {
    const up = document.createElement('canvas');
    const factor = targetH / h;
    up.width = Math.max(1, Math.round(w * factor));
    up.height = targetH;
    const uctx = up.getContext('2d', { willReadFrequently: true });
    if (uctx) {
      uctx.imageSmoothingEnabled = true;
      uctx.imageSmoothingQuality = 'high';
      uctx.drawImage(canvas, x0, y0, w, h, 0, 0, up.width, up.height);
      const img = uctx.getImageData(0, 0, up.width, up.height);
      return recognizeMathLineFromImageData(img.data, up.width, up.height);
    }
  }

  const img = ctx.getImageData(x0, y0, w, h);
  return recognizeMathLineFromImageData(img.data, w, h);
}

function boxOverlapRatio(a: NormalizedBox, b: NormalizedBox): number {
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(a.x + a.width, b.x + b.width);
  const iy2 = Math.min(a.y + a.height, b.y + b.height);
  if (ix2 <= ix1 || iy2 <= iy1) return 0;
  const inter = (ix2 - ix1) * (iy2 - iy1);
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  return minArea > 1e-12 ? inter / minArea : 0;
}

/**
 * Enhances raw OS OCR detections on a rendered page canvas:
 * 1. Recovers any visual text/equation lines completely missed by OS OCR (or
 *    only partially covered < 55% width by a tiny fragment like "n+p").
 * 2. Repairs any OS OCR box exhibiting math-garble signatures using our local
 *    offline mathematical glyph recognizer.
 */
export async function enhanceOcrBoxesWithCanvas(
  canvas: HTMLCanvasElement,
  osBoxes: ReadonlyArray<OcrTextBox>,
  ocrCropCallback?: (cropBytes: Uint8Array) => Promise<OcrTextBox[]>,
): Promise<OcrTextBox[]> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width < 32 || canvas.height < 32) {
    return [...osBoxes];
  }

  const result: OcrTextBox[] = osBoxes.map((b) => ({ ...b }));

  // 1. Repair existing OS OCR boxes that garbled a mathematical expression
  for (let i = 0; i < result.length; i += 1) {
    const box = result[i];
    if (!isGarbledMathOcrText(box.text)) continue;

    const proseCount = countRealProseWords(box.text.trim());
    const hasSevereQuantifierGarble =
      /\b[VE]\s*[A-Za-z0-9ε&€]\s*[<>]/.test(box.text) ||
      /\bN\s*\(\s*[E3ε&€]\s*\)/.test(box.text);
    if (proseCount >= 1 || !hasSevereQuantifierGarble) {
      // Mixed prose + math or already-readable algebraic line: preserve clean tokens and repair math garbles
      result[i] = { ...box, text: repairMixedMathOcrText(box.text) };
    } else {
      // Pure standalone formula line: run pixel-level math glyph recognizer, with plausibility guard
      const mathText = recognizeMathLineFromCanvas(canvas, box);
      const weirdCount = (mathText.match(/[¬∥⊂⊃∨∧∠∉±÷ℕℝℤℚℂ]/g) ?? []).length;
      const plausible =
        mathText.length >= 3 &&
        !mathText.includes('???') &&
        weirdCount <= Math.max(1, Math.floor(mathText.length * 0.12));
      result[i] = {
        ...box,
        text: plausible ? mathText : repairMixedMathOcrText(box.text),
      };
    }
  }

  // 2. Discover visual text/equation lines missed by OS OCR
  const pageImg = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const visualLines = detectVisualTextLinesFromImageData(
    pageImg.data,
    canvas.width,
    canvas.height,
  );

  for (const vLine of visualLines) {
    const overlapping = result.filter((b) => boxOverlapRatio(vLine, b) > 0.2);
    const coveredWidth = overlapping.reduce((acc, b) => {
      const ix1 = Math.max(vLine.x, b.x);
      const ix2 = Math.min(vLine.x + vLine.width, b.x + b.width);
      return acc + Math.max(0, ix2 - ix1);
    }, 0);

    // Already well-covered by OS OCR
    if (coveredWidth >= vLine.width * 0.55) {
      continue;
    }

    // Remove tiny partial fragments trapped inside this uncovered equation line
    if (overlapping.length > 0 && coveredWidth < vLine.width * 0.4) {
      for (const frag of overlapping) {
        const idx = result.indexOf(frag);
        if (idx >= 0) result.splice(idx, 1);
      }
    }

    let recoveredText = '';

    // Try fast padded single-line OS OCR crop first (recovers small/tracked headings like FORMULATION VARIATIONS)
    if (ocrCropCallback) {
      try {
        const sx = Math.max(0, Math.floor(vLine.x * canvas.width) - 4);
        const sy = Math.max(0, Math.floor(vLine.y * canvas.height) - 4);
        const sw = Math.min(canvas.width - sx, Math.ceil(vLine.width * canvas.width) + 8);
        const sh = Math.min(canvas.height - sy, Math.ceil(vLine.height * canvas.height) + 8);
        if (sw >= 8 && sh >= 6) {
          const upScale = sh < 48 ? 2.5 : 1.5;
          const pad = 24;
          const strip = document.createElement('canvas');
          strip.width = Math.round(sw * upScale) + pad * 2;
          strip.height = Math.round(sh * upScale) + pad * 2;
          const sctx = strip.getContext('2d');
          if (sctx) {
            sctx.fillStyle = '#ffffff';
            sctx.fillRect(0, 0, strip.width, strip.height);
            sctx.imageSmoothingEnabled = true;
            sctx.imageSmoothingQuality = 'high';
            sctx.drawImage(canvas, sx, sy, sw, sh, pad, pad, Math.round(sw * upScale), Math.round(sh * upScale));
            const blob = await new Promise<Blob | null>((resolve) =>
              strip.toBlob((b) => resolve(b), 'image/jpeg', 0.94),
            );
            if (blob) {
              const cropBoxes = await ocrCropCallback(new Uint8Array(await blob.arrayBuffer()));
              if (cropBoxes.length > 0) {
                recoveredText = cropBoxes
                  .sort((a, b) => a.x - b.x)
                  .map((b) => b.text)
                  .join(' ')
                  .trim();
              }
            }
          }
        }
      } catch {
        // fall through to local math recognizer
      }
    }

    if (!recoveredText || isGarbledMathOcrText(recoveredText)) {
      const mathText = recognizeMathLineFromCanvas(canvas, vLine);
      if (mathText.length >= 2 && !mathText.includes('???')) {
        recoveredText = mathText;
      }
    }

    if (recoveredText) {
      result.push({
        text: recoveredText,
        x: vLine.x,
        y: vLine.y,
        width: vLine.width,
        height: vLine.height,
      });
    }
  }

  return result;
}
