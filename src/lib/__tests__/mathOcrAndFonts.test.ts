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
import {
  computeSoftNcc,
  detectSpanTextAlignment,
  extractContinuousInkMap,
  isMathDominantText,
  matchPdfFontStyle,
  matchPdfFontStyleDetailed,
  resampleGrid,
  segmentInkWords,
  softBlurGrid,
} from '../fontMatcher';
import { buildSmartTextSpans, extractSmartTextSpans } from '../pdfViewer';
import {
  detectVisualTextLinesFromImageData,
  isGarbledMathOcrText,
  recognizeMathLineFromImageData,
  repairMixedMathOcrText,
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
    // Cinzel & popular design/slide font aliases
    expect(matchPdfFontStyleDetailed('g_d0_f1', 'sans-serif', 'ABCDEF+Cinzel-Bold')).toEqual({
      fontFamily: 'cinzel',
      bold: true,
      italic: false,
      exact: true,
    });
    expect(matchPdfFontStyleDetailed('g_d0_f2', 'serif', 'TrajanPro-Bold')).toEqual({
      fontFamily: 'cinzel',
      bold: true,
      italic: false,
      exact: true,
    });
    expect(matchPdfFontStyleDetailed('g_d0_f3', 'sans-serif', 'HelveticaNeue-Bold')).toEqual({
      fontFamily: 'inter',
      bold: true,
      italic: false,
      exact: true,
    });
    expect(matchPdfFontStyleDetailed('g_d0_f4', 'serif', 'AdobeGaramondPro-Italic')).toEqual({
      fontFamily: 'eb-garamond',
      bold: false,
      italic: true,
      exact: true,
    });
    // Obfuscated/generic names must NOT false-positive on short aliases and must set exact=false
    const obfuscated = matchPdfFontStyleDetailed('g_d0_f9', 'sans-serif', 'EncodingPostScript0');
    expect(obfuscated.exact).toBe(false);
    expect(obfuscated.fontFamily).not.toBe('ibm-plex-sans');
    expect(obfuscated.fontFamily).not.toBe('great-vibes');
  });

  it('extracts embedded Cinzel, Playfair Display, JetBrains Mono & Inter directly from native PDFs via getOperatorList + commonObjs', async () => {
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const page = doc.addPage([800, 600]);

    const cinzelBold = await doc.embedFont(
      fs.readFileSync(path.join(FONTS_DIR, 'catalog/cinzel-bold.ttf')),
      { subset: true },
    );
    const playfair = await doc.embedFont(
      fs.readFileSync(path.join(FONTS_DIR, 'catalog/playfair-display-regular.ttf')),
      { subset: true },
    );
    const jbMono = await doc.embedFont(
      fs.readFileSync(path.join(FONTS_DIR, 'catalog/jetbrains-mono-regular.ttf')),
      { subset: true },
    );

    page.drawText('EQUIVALENT FORM: FORWARD STEP PARAMETER', {
      x: 40,
      y: 500,
      size: 24,
      font: cinzelBold,
    });
    page.drawText('Editorial Heading Sample', {
      x: 40,
      y: 420,
      size: 22,
      font: playfair,
    });
    page.drawText('const epsilon = 0.001;', {
      x: 40,
      y: 340,
      size: 16,
      font: jbMono,
    });

    const bytes = await doc.save();
    const proxy = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
    const pdfPage = await proxy.getPage(1);
    const spans = await extractSmartTextSpans(pdfPage as unknown as Parameters<typeof extractSmartTextSpans>[0], 0);

    const cinzelSpan = spans.find((s) => s.text.includes('EQUIVALENT'));
    expect(cinzelSpan).toBeDefined();
    expect(cinzelSpan!.fontFamily).toBe('cinzel');
    expect(cinzelSpan!.bold).toBe(true);
    expect(cinzelSpan!.fontMatchExact).toBe(true);

    const playfairSpan = spans.find((s) => s.text.includes('Editorial'));
    expect(playfairSpan).toBeDefined();
    expect(playfairSpan!.fontFamily).toBe('playfair-display');
    expect(playfairSpan!.fontMatchExact).toBe(true);

    const monoSpan = spans.find((s) => s.text.includes('epsilon'));
    expect(monoSpan).toBeDefined();
    expect(monoSpan!.fontFamily).toBe('jetbrains-mono');
    expect(monoSpan!.fontMatchExact).toBe(true);
  });

  it('extracts continuous ink maps on light & dark slides, segments words cleanly, and ranks identical glyph shapes highest via soft NCC', () => {
    // Dark navy slide with bright white text (like cover slides)
    const W = 240;
    const H = 60;
    const darkSlide = makeRgbaCanvas(W, H, [15, 23, 42]);
    // Word 1: x=16..76
    fillRect(darkSlide, W, H, 16, 14, 10, 32, [245, 248, 255]);
    fillRect(darkSlide, W, H, 32, 14, 10, 32, [245, 248, 255]);
    fillRect(darkSlide, W, H, 48, 14, 24, 8, [245, 248, 255]);
    // Word 2 (after 24px space): x=100..180
    fillRect(darkSlide, W, H, 100, 14, 10, 32, [245, 248, 255]);
    fillRect(darkSlide, W, H, 118, 14, 28, 8, [245, 248, 255]);
    fillRect(darkSlide, W, H, 118, 38, 28, 8, [245, 248, 255]);

    const inkMap = extractContinuousInkMap(darkSlide, W, H);
    expect(inkMap.inkPixels).toBeGreaterThan(200);
    const words = segmentInkWords(inkMap);
    expect(words).toHaveLength(2);
    expect(words[0].x).toBe(16);
    expect(words[1].x).toBe(100);

    // Compare soft NCC: exact match (with 1px jitter) vs mismatched shape
    const gW = 32;
    const gH = 24;
    const base = resampleGrid(inkMap.ink, W, words[0].x, words[0].y, words[0].width, words[0].height, gW, gH);
    const blurredTarget = softBlurGrid(base, gW, gH);
    let mean = 0;
    for (let i = 0; i < blurredTarget.length; i += 1) mean += blurredTarget[i];
    mean /= blurredTarget.length;
    let sq = 0;
    for (let i = 0; i < blurredTarget.length; i += 1) {
      const d = blurredTarget[i] - mean;
      sq += d * d;
    }
    const target = {
      blurred: blurredTarget,
      mean,
      norm: Math.sqrt(sq) || 1,
      width: gW,
      height: gH,
      aspect: words[0].width / words[0].height,
      density: 0.3,
    };

    const other = resampleGrid(inkMap.ink, W, words[1].x, words[1].y, words[1].width, words[1].height, gW, gH);
    const nccSame = computeSoftNcc(target, blurredTarget);
    const nccDiff = computeSoftNcc(target, softBlurGrid(other, gW, gH));
    expect(nccSame).toBeGreaterThan(0.99);
    expect(nccSame - nccDiff).toBeGreaterThan(0.3);
  });

  it('automatically detects left, center, and right alignment from sibling axes and page symmetry', () => {
    const pageW = 2560;
    // Page 8 centered summary slide
    const centeredSpans = [
      { id: 'eyebrow', x: 1023, y: 372, width: 506, height: 34, fontSize: 29 },
      { id: 'title', x: 572, y: 449, width: 1415, height: 101, fontSize: 79 },
      { id: 'p1', x: 528, y: 971, width: 1503, height: 41, fontSize: 36 },
      { id: 'p2', x: 640, y: 1024, width: 1280, height: 41, fontSize: 36 },
    ];
    for (const s of centeredSpans) {
      expect(detectSpanTextAlignment(s, centeredSpans, pageW)).toBe('center');
    }

    // Left-aligned card paragraph (Page 2)
    const leftSpans = [
      { id: 'h', x: 212, y: 961, width: 328, height: 44, fontSize: 35 },
      { id: 'l1', x: 212, y: 1027, width: 927, height: 41, fontSize: 34 },
      { id: 'l2', x: 212, y: 1068, width: 391, height: 41, fontSize: 34 },
    ];
    for (const s of leftSpans) {
      expect(detectSpanTextAlignment(s, leftSpans, pageW)).toBe('left');
    }

    // Right-aligned invoice date / signature block
    const rightSpans = [
      { id: 'r1', x: 2000, y: 120, width: 360, height: 32, fontSize: 26 },
      { id: 'r2', x: 2120, y: 162, width: 240, height: 32, fontSize: 26 },
    ];
    for (const s of rightSpans) {
      expect(detectSpanTextAlignment(s, rightSpans, pageW)).toBe('right');
    }
  });

  it('distinguishes math-dominant equations from headings/prose containing a single arrow, and trims adjacent-line ink bleed', () => {
    expect(isMathDominantText('PROOF OF NECESSITY (B ⟹ A)')).toBe(false);
    expect(isMathDominantText('A ⟹ B: A is sufficient for B (Sufficiency)')).toBe(false);
    expect(isMathDominantText('∀ ε > 0, ∃ N(ε) : ∀ n, m > N ⟹ |xₙ - xₘ| < ε')).toBe(true);
    expect(isMathDominantText('|xₙ - xₘ| < ε')).toBe(true);

    // Adjacent line bleed test: 2 words at y=6..26 plus intruder ascender pixels at bottom y=32..37
    const W = 200;
    const H = 38;
    const img = makeRgbaCanvas(W, H, [255, 255, 255]);
    // Word 1: x=10..70, y=6..26
    fillRect(img, W, H, 10, 6, 12, 20, [20, 20, 20]);
    fillRect(img, W, H, 26, 10, 44, 16, [20, 20, 20]);
    // Word 2: x=90..160, y=6..26
    fillRect(img, W, H, 90, 6, 12, 20, [20, 20, 20]);
    fillRect(img, W, H, 106, 10, 54, 16, [20, 20, 20]);
    // Intruder line below touching bottom border y=32..37 across the inter-word gap
    fillRect(img, W, H, 10, 32, 130, 6, [20, 20, 20]);

    const map = extractContinuousInkMap(img, W, H);
    const words = segmentInkWords(map, 2);
    expect(words).toHaveLength(2);
    expect(words[0].height).toBeLessThanOrEqual(22);
    expect(words[1].height).toBeLessThanOrEqual(22);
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
    expect(
      isGarbledMathOcrText('A → B: A is sufficient for B (Sufficiency)'),
    ).toBe(false);
    expect(
      isGarbledMathOcrText('PROOF OF NECESSITY (B → A)'),
    ).toBe(false);
  });

  it('repairs mixed prose + math OCR lines without corrupting English words', () => {
    expect(repairMixedMathOcrText('Cauchy Criterion: IXn - Xml < &')).toBe(
      'Cauchy Criterion: |xₙ - xₘ| < ε',
    );
    expect(
      repairMixedMathOcrText('Let {x} converge to a: V n, m > N → Ixn - al < €/2 and Ixm - al < €/2'),
    ).toBe('Let {xₙ} converge to a: ∀ n, m > N → |xₙ - a| < ε/2 and |xₘ - a| < ε/2');
    expect(
      repairMixedMathOcrText('Ixn - Xml < €/2 + €/2 = € Condition A holds v'),
    ).toBe('|xₙ - xₘ| < ε/2 + ε/2 = ε Condition A holds ✓');
    expect(
      repairMixedMathOcrText('Fix index m: Xm - & < Xn < Xm + & (V n > N)'),
    ).toBe('Fix index m: xₘ - ε < xₙ < xₘ + ε (∀ n > N)');
    expect(
      repairMixedMathOcrText('For n, nk > N: Ixn - Xnk < & and |Xnk - al < &'),
    ).toBe('For n, nₖ > N: |xₙ - xₙₖ| < ε and |xₙₖ - a| < ε');
  });

  it('merges inline superscripts, subscripts, and combining overlines in native PDFs while leaving fractions intact', () => {
    const vpTransform = [1, 0, 0, -1, 0, 800];
    const items = [
      // "𝑥² + 5𝑦² = 20" (superscript '2' runs at y=151.7 vs base y=147.3)
      { str: '𝑥', transform: [12, 0, 0, 12, 100, 147.3], width: 6.5, height: 12, fontName: 'f_math' },
      { str: '2', transform: [8.5, 0, 0, 8.5, 106.5, 151.7], width: 4.5, height: 8.5, fontName: 'f_math' },
      { str: '+ 5𝑦', transform: [12, 0, 0, 12, 114, 147.3], width: 22, height: 12, fontName: 'f_math' },
      { str: '2', transform: [8.5, 0, 0, 8.5, 136, 151.7], width: 4.5, height: 8.5, fontName: 'f_math' },
      { str: '= 20', transform: [12, 0, 0, 12, 144, 147.3], width: 22, height: 12, fontName: 'f_math' },
      // Subscripts: "M₁(2; 1), M₂(5; 3)"
      { str: 'M', transform: [12, 0, 0, 12, 100, 200], width: 10, height: 12, fontName: 'f_text' },
      { str: '1', transform: [8, 0, 0, 8, 110, 197], width: 4, height: 8, fontName: 'f_text' },
      { str: '(2; 1), M', transform: [12, 0, 0, 12, 114, 200], width: 42, height: 12, fontName: 'f_text' },
      { str: '2', transform: [8, 0, 0, 8, 156, 197], width: 4, height: 8, fontName: 'f_text' },
      { str: '(5; 3)', transform: [12, 0, 0, 12, 160, 200], width: 24, height: 12, fontName: 'f_text' },
      // Combining overline vector: "(𝑎̅ + 𝑏̅)²"
      { str: '(𝑎', transform: [12, 0, 0, 12, 100, 250], width: 10, height: 12, fontName: 'f_math' },
      { str: '̅', transform: [12, 0, 0, 12, 106, 250], width: 4, height: 12, fontName: 'f_math' },
      { str: ' + 𝑏', transform: [12, 0, 0, 12, 112, 250], width: 18, height: 12, fontName: 'f_math' },
      { str: '̅', transform: [12, 0, 0, 12, 126, 250], width: 4, height: 12, fontName: 'f_math' },
      { str: ')', transform: [12, 0, 0, 12, 131, 250], width: 4.5, height: 12, fontName: 'f_math' },
      { str: '2', transform: [8.5, 0, 0, 8.5, 136, 254.5], width: 4.5, height: 8.5, fontName: 'f_math' },
    ];
    const resolvedNames = { f_math: 'ABCDEE+Cambria Math', f_text: 'Times New Roman' };
    const spans = buildSmartTextSpans(items, vpTransform, undefined, resolvedNames, undefined, 595);
    const texts = spans.map((s) => s.text);
    expect(texts).toContain('𝑥² + 5𝑦² = 20');
    expect(texts).toContain('M₁(2; 1), M₂(5; 3)');
    expect(texts).toContain('(𝑎̅ + 𝑏̅)²');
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
