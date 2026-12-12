import fs from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import {
  FONT_CATALOG,
  FONT_CATEGORIES,
  getCssFontFamily,
  normalizeFontId,
  resolveFontDefinition,
} from '../fontCatalog';
import { matchPdfFontStyle } from '../fontMatcher';
import {
  detectVisualTextLinesFromImageData,
  isGarbledMathOcrText,
  recognizeMathLineFromImageData,
  type GlyphTemplate,
} from '../mathOcrEngine';
import { exportDocumentToPdf } from '../pdfExporter';
import type { Annotation, PageEntry, PdfSource } from '../../types/pdf';

const FONTS_DIR = path.resolve(__dirname, '../../assets/fonts');

function makeRgbaCanvas(width: number, height: number, bg = [255, 255, 255]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = bg[0];
    data[i * 4 + 1] = bg[1];
    data[i * 4 + 2] = bg[2];
    data[i * 4 + 3] = 255;
  }
  return data;
}

function fillRect(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  color = [12, 100, 140],
) {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y0 + rh)); y += 1) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x0 + rw)); x += 1) {
      const o = (y * w + x) * 4;
      data[o] = color[0];
      data[o + 1] = color[1];
      data[o + 2] = color[2];
      data[o + 3] = 255;
    }
  }
}

function drawThickLine(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  radius = 1.5,
  color = [12, 100, 140],
) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 2));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const cx = x1 + (x2 - x1) * t;
    const cy = y1 + (y2 - y1) * t;
    fillRect(data, w, h, cx - radius, cy - radius, radius * 2 + 1, radius * 2 + 1, color);
  }
}

function makeSimpleTemplate(
  char: string,
  draw: (grid: Float32Array, size: number) => void,
  aspect: number,
): GlyphTemplate {
  const size = 24;
  const vec = new Float32Array(size * size);
  draw(vec, size);
  let sq = 0;
  for (let i = 0; i < vec.length; i += 1) sq += vec[i] * vec[i];
  return { char, vec, aspect, norm: Math.sqrt(sq) || 1 };
}

describe('60-font studio catalog & automatic font matching', () => {
  it('bundles exactly 60 curated open-source fonts (6 categories x 10 fonts) with valid TTFs and 100% math coverage', () => {
    expect(FONT_CATALOG).toHaveLength(60);
    for (const cat of FONT_CATEGORIES) {
      const count = FONT_CATALOG.filter((f) => f.category === cat).length;
      expect(count).toBe(10);
    }

    for (const def of FONT_CATALOG) {
      const fullPath = path.join(FONTS_DIR, def.files.regular);
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      const fk = fontkit.create(buf);
      expect(fk.numGlyphs).toBeGreaterThan(50);
      expect(getCssFontFamily(def.id)).toContain(def.label);
    }

    // Legacy aliases resolve cleanly
    expect(normalizeFontId('sans')).toBe('noto-sans');
    expect(normalizeFontId('serif')).toBe('noto-serif');
    expect(normalizeFontId('mono')).toBe('noto-sans-mono');
    expect(resolveFontDefinition('inter').label).toBe('Inter');

    // Verify union (NotoSansMath + STIXTwoMath + NotoSans) covers 100% of math symbols, Greek & subscripts/superscripts
    const notoMath = fontkit.create(
      fs.readFileSync(path.join(FONTS_DIR, 'math/NotoSansMath-Regular.ttf')),
    );
    const stixMath = fontkit.create(
      fs.readFileSync(path.join(FONTS_DIR, 'math/STIXTwoMath-Regular.ttf')),
    );
    const notoSans = fontkit.create(
      fs.readFileSync(path.join(FONTS_DIR, 'NotoSans-Regular.ttf')),
    );
    const allMathChars = Array.from(
      '∀∃∄∈∉∋⊂⊃⊆⊇∪∩∧∨¬⇒⇐⇔⟹⟺→←↔↦∂∇∑∏∫∬∭∮√∛∜∞≈≠≡≤≥≪≫±∓×÷⋅∗∘⊕⊗⊥∥∠△□ℝℕℤℚℂαβγδεϵζηθικλμνξπρστυφϕχψωΓΔΘΛΞΠΣΦΨΩ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ𝑥𝑦𝑧',
    );
    const missing = allMathChars.filter((ch) => {
      const cp = ch.codePointAt(0)!;
      return (
        !notoMath.hasGlyphForCodePoint(cp) &&
        !stixMath.hasGlyphForCodePoint(cp) &&
        !notoSans.hasGlyphForCodePoint(cp)
      );
    });
    expect(missing).toEqual([]);
  });

  it('auto-matches native PDF fonts to the exact or closest bundled font', () => {
    expect(matchPdfFontStyle('F1', 'serif', 'ABCDEF+TimesNewRomanPS-BoldMT')).toEqual({
      fontFamily: 'stix-two-text',
      bold: true,
      italic: false,
    });
    expect(matchPdfFontStyle('F2', 'monospace', 'JetBrainsMono-Regular')).toEqual({
      fontFamily: 'jetbrains-mono',
      bold: false,
      italic: false,
    });
    expect(matchPdfFontStyle('F3', 'serif', 'PlayfairDisplay-Bold')).toEqual({
      fontFamily: 'playfair-display',
      bold: true,
      italic: false,
    });
    expect(matchPdfFontStyle('CMMI10', 'serif', 'CMMI10', '∀ ε > 0')).toEqual({
      fontFamily: 'stix-two-math',
      bold: false,
      italic: true,
    });
    expect(matchPdfFontStyle('F4', 'sans-serif', 'Inter-Regular')).toEqual({
      fontFamily: 'inter',
      bold: false,
      italic: false,
    });
    expect(matchPdfFontStyle('F5', 'monospace', 'CourierNewPSMT')).toEqual({
      fontFamily: 'courier-prime',
      bold: false,
      italic: false,
    });
  });
});

describe('offline math OCR & visual line recovery', () => {
  it('flags garbled math OCR output while leaving English and Turkish prose untouched', () => {
    expect(
      isGarbledMathOcrText('V E > O, E N(E) : V n, I > N -> IXn - Xml <E'),
    ).toBe(true);
    expect(
      isGarbledMathOcrText('V E > 0, E N(E) : V n > N, V p > 0 -> IXn+p - Xn| < E'),
    ).toBe(true);
    expect(
      isGarbledMathOcrText('Equivalent formulation setting m = n + p where p > 0:'),
    ).toBe(false);
    expect(
      isGarbledMathOcrText('A number sequence (xₙ) is convergent if and only if:'),
    ).toBe(false);
    expect(
      isGarbledMathOcrText('Türkçe açıklama metni: her sayı dizisi yakınsaktır.'),
    ).toBe(false);
  });

  it('detects visual text/equation lines while ignoring long thin card borders', () => {
    const W = 600;
    const H = 300;
    const data = makeRgbaCanvas(W, H, [248, 250, 252]);

    // Long thin card border (should be ignored)
    fillRect(data, W, H, 20, 20, 560, 2, [200, 210, 220]);
    fillRect(data, W, H, 20, 270, 560, 2, [200, 210, 220]);

    // Synthetic equation line of 10 distinct character blocks at y=120..144
    for (let i = 0; i < 10; i += 1) {
      fillRect(data, W, H, 80 + i * 26, 120, 14, 24, [15, 110, 150]);
    }

    const lines = detectVisualTextLinesFromImageData(data, W, H);
    expect(lines.length).toBeGreaterThanOrEqual(1);
    const eqLine = lines.find((l) => l.y > 0.35 && l.y < 0.5);
    expect(eqLine).toBeDefined();
    expect(eqLine!.width).toBeGreaterThan(0.35);
    expect(eqLine!.height).toBeLessThan(0.15);
  });

  it('recognizes mathematical quantifiers, operators, arrows, pipes, and subscripts from pixel strips', () => {
    const W = 560;
    const H = 96;
    const data = makeRgbaCanvas(W, H, [255, 255, 255]);
    const capTop = 18;
    const baseline = 62;
    const xTop = 38;

    // 1. '∀' at x=20..48 (inverted A: open at top, two legs meeting at bottom apex, mid crossbar -> 1 enclosed triangle hole)
    drawThickLine(data, W, H, 22, capTop, 34, baseline, 1.8);
    drawThickLine(data, W, H, 46, capTop, 34, baseline, 1.8);
    drawThickLine(data, W, H, 26, 36, 42, 36, 1.8);

    // 2. 'ε' at x=66..86 (x-height, open on right, 3 horizontal prongs, 0 holes)
    fillRect(data, W, H, 66, xTop, 4, baseline - xTop, [12, 100, 140]);
    fillRect(data, W, H, 66, xTop, 18, 4, [12, 100, 140]);
    fillRect(data, W, H, 66, Math.floor((xTop + baseline) / 2) - 2, 16, 4, [12, 100, 140]);
    fillRect(data, W, H, 66, baseline - 4, 18, 4, [12, 100, 140]);

    // 3. '>' at x=104..128 (2 left arms, 1 right apex)
    drawThickLine(data, W, H, 106, 30, 126, 44, 1.8);
    drawThickLine(data, W, H, 106, 58, 126, 44, 1.8);

    // 4. '∃' at x=150..176 (full cap height, right spine, 3 left prongs)
    fillRect(data, W, H, 172, capTop, 4, baseline - capTop, [12, 100, 140]);
    fillRect(data, W, H, 150, capTop, 24, 4, [12, 100, 140]);
    fillRect(data, W, H, 150, Math.floor((capTop + baseline) / 2) - 2, 24, 4, [12, 100, 140]);
    fillRect(data, W, H, 150, baseline - 4, 24, 4, [12, 100, 140]);

    // 5. ':' at x=196..202 (two vertically aligned dots)
    fillRect(data, W, H, 196, 34, 5, 5, [12, 100, 140]);
    fillRect(data, W, H, 196, 54, 5, 5, [12, 100, 140]);

    // 6. '⟹' at x=224..284 (double shaft + right arrowhead)
    fillRect(data, W, H, 224, 36, 46, 4, [12, 100, 140]);
    fillRect(data, W, H, 224, 48, 46, 4, [12, 100, 140]);
    drawThickLine(data, W, H, 266, 30, 282, 44, 2);
    drawThickLine(data, W, H, 266, 58, 282, 44, 2);

    // 7. '|' at x=306..310 (extends below baseline)
    fillRect(data, W, H, 306, capTop - 2, 4, baseline - capTop + 14, [12, 100, 140]);

    // 8. 'x' at x=318..338 (diagonal cross at x-height)
    drawThickLine(data, W, H, 318, xTop, 336, baseline, 1.8);
    drawThickLine(data, W, H, 336, xTop, 318, baseline, 1.8);

    // 9. subscript 'n' at x=343..356 (below baseline, 2 stems)
    fillRect(data, W, H, 343, 52, 3, 18, [12, 100, 140]);
    fillRect(data, W, H, 353, 52, 3, 18, [12, 100, 140]);
    fillRect(data, W, H, 343, 52, 13, 3, [12, 100, 140]);

    // 10. '-' at x=376..396
    fillRect(data, W, H, 376, 42, 20, 4, [12, 100, 140]);

    // 11. 'x' at x=414..434
    drawThickLine(data, W, H, 414, xTop, 432, baseline, 1.8);
    drawThickLine(data, W, H, 432, xTop, 414, baseline, 1.8);

    // 12. subscript 'm' at x=439..458 (below baseline, 3 stems)
    fillRect(data, W, H, 439, 52, 3, 18, [12, 100, 140]);
    fillRect(data, W, H, 447, 52, 3, 18, [12, 100, 140]);
    fillRect(data, W, H, 455, 52, 3, 18, [12, 100, 140]);
    fillRect(data, W, H, 439, 52, 19, 3, [12, 100, 140]);

    // 13. '|' at x=466..470
    fillRect(data, W, H, 466, capTop - 2, 4, baseline - capTop + 14, [12, 100, 140]);

    // 14. '<' at x=490..514
    drawThickLine(data, W, H, 512, 30, 492, 44, 1.8);
    drawThickLine(data, W, H, 512, 58, 492, 44, 1.8);

    const customAtlas: GlyphTemplate[] = [
      makeSimpleTemplate(
        'x',
        (g, s) => {
          for (let i = 0; i < s; i += 1) {
            for (let d = -2; d <= 2; d += 1) {
              const x1 = i + d;
              const x2 = s - 1 - i + d;
              if (x1 >= 0 && x1 < s) g[i * s + x1] = 1;
              if (x2 >= 0 && x2 < s) g[i * s + x2] = 1;
            }
          }
        },
        0.85,
      ),
      makeSimpleTemplate(
        'n',
        (g, s) => {
          for (let y = 0; y < s; y += 1) {
            for (let d = 0; d < 4; d += 1) {
              g[y * s + d] = 1;
              g[y * s + (s - 1 - d)] = 1;
            }
          }
          for (let y = 0; y < 4; y += 1) {
            for (let x = 0; x < s; x += 1) g[y * s + x] = 1;
          }
        },
        0.75,
      ),
      makeSimpleTemplate(
        'm',
        (g, s) => {
          for (let y = 0; y < s; y += 1) {
            for (let d = 0; d < 3; d += 1) {
              g[y * s + d] = 1;
              g[y * s + 10 + d] = 1;
              g[y * s + (s - 1 - d)] = 1;
            }
          }
          for (let y = 0; y < 4; y += 1) {
            for (let x = 0; x < s; x += 1) g[y * s + x] = 1;
          }
        },
        1.05,
      ),
    ];

    const recognized = recognizeMathLineFromImageData(data, W, H, customAtlas);
    expect(recognized).toContain('∀');
    expect(recognized).toContain('ε');
    expect(recognized).toContain('>');
    expect(recognized).toContain('∃');
    expect(recognized).toContain(':');
    expect(recognized).toContain('⟹');
    expect(recognized).toContain('|xₙ - xₘ|');
    expect(recognized).toContain('<');
  });
});

describe('per-run math & Turkish PDF export across bundled studio fonts', () => {
  it('exports complex math + Turkish UTF-8 strings cleanly across Inter, Playfair Display, JetBrains Mono, and Caveat', async () => {
    const srcDoc = await PDFDocument.create();
    srcDoc.addPage([800, 600]);
    const srcBytes = await srcDoc.save();
    const source: PdfSource = { id: 's-math', name: 'math.pdf', bytes: srcBytes };
    const pages: PageEntry[] = [
      {
        id: 'pg-math',
        sourceId: 's-math',
        sourcePageIndex: 0,
        originalRotation: 0,
        extraRotation: 0,
        cropBox: { x: 0, y: 0, width: 800, height: 600 },
      },
    ];

    const sample =
      'Teorem (ğşıİöüç): ∀ ε > 0, ∃ N(ε) ∈ ℕ : ∀ n, m > N ⟹ |xₙ − xₘ| < ε ∧ ∑ ∫ √x ≤ ∞';
    const families = ['inter', 'playfair-display', 'jetbrains-mono', 'caveat'] as const;
    const annotations: Annotation[] = families.map((fam, idx) => ({
      id: `math-${fam}`,
      pageId: 'pg-math',
      type: 'text',
      x: 40,
      y: 60 + idx * 80,
      width: 700,
      height: 40,
      text: sample,
      fontSize: 16,
      fontFamily: fam,
      color: '#0f4c75',
      align: 'left',
      bold: idx % 2 === 1,
      italic: false,
      baselineOffset: 16,
      lineHeight: 1.38,
    }));

    const exported = await exportDocumentToPdf({
      sources: { 's-math': source },
      pages,
      annotationsByPage: { 'pg-math': annotations },
    });

    expect(exported.byteLength).toBeGreaterThan(2000);
    const proxy = await pdfjs.getDocument({ data: exported.slice(), verbosity: 0 }).promise;
    const page = await proxy.getPage(1);
    const tc = await page.getTextContent();
    const fullText = tc.items
      .filter((it): it is typeof it & { str: string } => 'str' in it)
      .map((it) => it.str)
      .join('');
    expect(fullText).toContain('Teorem');
    expect(fullText).toContain('ğşıİöüç');
    expect(fullText).toContain('∀');
    expect(fullText).toContain('∃');
    expect(fullText).toContain('⟹');
    expect(fullText).toContain('ε');
    expect(fullText).toContain('∑');
    expect(fullText).toContain('∫');
    expect(fullText).toContain('∞');
  });
});
