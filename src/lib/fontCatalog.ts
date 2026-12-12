import type { CatalogFontId, FontCategory, FontFamily } from '../types/pdf';

export interface FontDefinition {
  id: CatalogFontId;
  label: string;
  category: FontCategory;
  cssFamily: string;
  avgWidthRatio: number;
  files: {
    regular: string;
    bold?: string;
    italic?: string;
    boldItalic?: string;
  };
  aliases: string[];
}

function makeCssStack(label: string, category: FontCategory): string {
  if (category === 'serif' || category === 'math') {
    if (label === 'Noto Sans Math') {
      return '"Noto Sans Math", "STIX Two Math", "Noto Sans", sans-serif';
    }
    if (label === 'STIX Two Math') {
      return '"STIX Two Math", "Noto Sans Math", "STIX Two Text", serif';
    }
    return `"${label}", "STIX Two Math", "Noto Sans Math", "Noto Serif", Georgia, serif`;
  }
  if (category === 'mono') {
    return `"${label}", "Noto Sans Math", "STIX Two Math", "Noto Sans Mono", monospace`;
  }
  return `"${label}", "Noto Sans Math", "STIX Two Math", "Noto Sans", -apple-system, BlinkMacSystemFont, sans-serif`;
}

export const FONT_CATEGORIES: ReadonlyArray<FontCategory> = [
  'sans',
  'serif',
  'math',
  'mono',
  'display',
  'handwriting',
];

export const FONT_CATALOG: ReadonlyArray<FontDefinition> = [
  // ── Sans-Serif (10) ───────────────────────────────────────────────
  {
    id: 'noto-sans',
    label: 'Noto Sans',
    category: 'sans',
    cssFamily: makeCssStack('Noto Sans', 'sans'),
    avgWidthRatio: 0.505,
    files: {
      regular: 'NotoSans-Regular.ttf',
      bold: 'NotoSans-Bold.ttf',
      italic: 'NotoSans-Italic.ttf',
      boldItalic: 'NotoSans-BoldItalic.ttf',
    },
    aliases: ['notosans', 'noto sans'],
  },
  {
    id: 'inter',
    label: 'Inter',
    category: 'sans',
    cssFamily: makeCssStack('Inter', 'sans'),
    avgWidthRatio: 0.508,
    files: {
      regular: 'catalog/inter-regular.ttf',
      bold: 'catalog/inter-bold.ttf',
      italic: 'catalog/inter-italic.ttf',
    },
    aliases: ['inter', 'helvetica', 'helvetica neue', 'arial', 'sf pro', 'sfpro', 'segoe ui', 'segoe', 'system-ui', 'geist', 'switzer', 'satoshi', 'neue haas'],
  },
  {
    id: 'roboto',
    label: 'Roboto',
    category: 'sans',
    cssFamily: makeCssStack('Roboto', 'sans'),
    avgWidthRatio: 0.474,
    files: {
      regular: 'catalog/roboto-regular.ttf',
      bold: 'catalog/roboto-bold.ttf',
      italic: 'catalog/roboto-italic.ttf',
    },
    aliases: ['roboto', 'calibri', 'carlito', 'liberation sans', 'dejavu sans', 'tahoma'],
  },
  {
    id: 'open-sans',
    label: 'Open Sans',
    category: 'sans',
    cssFamily: makeCssStack('Open Sans', 'sans'),
    avgWidthRatio: 0.495,
    files: {
      regular: 'catalog/open-sans-regular.ttf',
      bold: 'catalog/open-sans-bold.ttf',
      italic: 'catalog/open-sans-italic.ttf',
    },
    aliases: ['opensans', 'open sans', 'myriad', 'myriad pro', 'frutiger', 'verdana', 'pt sans', 'source sans', 'nunito'],
  },
  {
    id: 'dm-sans',
    label: 'DM Sans',
    category: 'sans',
    cssFamily: makeCssStack('DM Sans', 'sans'),
    avgWidthRatio: 0.491,
    files: {
      regular: 'catalog/dm-sans-regular.ttf',
      bold: 'catalog/dm-sans-bold.ttf',
      italic: 'catalog/dm-sans-italic.ttf',
    },
    aliases: ['dmsans', 'dm sans', 'product sans', 'google sans', 'work sans', 'epilogue', 'sora'],
  },
  {
    id: 'plus-jakarta-sans',
    label: 'Plus Jakarta Sans',
    category: 'sans',
    cssFamily: makeCssStack('Plus Jakarta Sans', 'sans'),
    avgWidthRatio: 0.493,
    files: {
      regular: 'catalog/plus-jakarta-sans-regular.ttf',
      bold: 'catalog/plus-jakarta-sans-bold.ttf',
      italic: 'catalog/plus-jakarta-sans-italic.ttf',
    },
    aliases: ['plusjakarta', 'plus jakarta', 'jakarta'],
  },
  {
    id: 'montserrat',
    label: 'Montserrat',
    category: 'sans',
    cssFamily: makeCssStack('Montserrat', 'sans'),
    avgWidthRatio: 0.526,
    files: {
      regular: 'catalog/montserrat-regular.ttf',
      bold: 'catalog/montserrat-bold.ttf',
      italic: 'catalog/montserrat-italic.ttf',
    },
    aliases: ['montserrat', 'gotham', 'proxima nova', 'proxima', 'avenir next', 'metropolis', 'figtree', 'urbanist'],
  },
  {
    id: 'poppins',
    label: 'Poppins',
    category: 'sans',
    cssFamily: makeCssStack('Poppins', 'sans'),
    avgWidthRatio: 0.522,
    files: {
      regular: 'catalog/poppins-regular.ttf',
      bold: 'catalog/poppins-bold.ttf',
      italic: 'catalog/poppins-italic.ttf',
    },
    aliases: ['poppins', 'circular', 'century gothic', 'avant garde', 'quicksand', 'mulish'],
  },
  {
    id: 'lato',
    label: 'Lato',
    category: 'sans',
    cssFamily: makeCssStack('Lato', 'sans'),
    avgWidthRatio: 0.466,
    files: {
      regular: 'catalog/lato-regular.ttf',
      bold: 'catalog/lato-bold.ttf',
      italic: 'catalog/lato-italic.ttf',
    },
    aliases: ['lato', 'gill sans', 'trebuchet', 'trebuchet ms', 'karla', 'barlow', 'rubik'],
  },
  {
    id: 'ibm-plex-sans',
    label: 'IBM Plex Sans',
    category: 'sans',
    cssFamily: makeCssStack('IBM Plex Sans', 'sans'),
    avgWidthRatio: 0.483,
    files: {
      regular: 'catalog/ibm-plex-sans-regular.ttf',
      bold: 'catalog/ibm-plex-sans-bold.ttf',
      italic: 'catalog/ibm-plex-sans-italic.ttf',
    },
    aliases: ['ibmplexsans', 'ibm plex sans', 'plex sans', 'ff din', 'din pro', 'din next', 'public sans', 'heebo'],
  },

  // ── Serif (10) ────────────────────────────────────────────────────
  {
    id: 'noto-serif',
    label: 'Noto Serif',
    category: 'serif',
    cssFamily: makeCssStack('Noto Serif', 'serif'),
    avgWidthRatio: 0.51,
    files: {
      regular: 'NotoSerif-Regular.ttf',
      bold: 'NotoSerif-Bold.ttf',
      italic: 'NotoSerif-Italic.ttf',
      boldItalic: 'NotoSerif-BoldItalic.ttf',
    },
    aliases: ['notoserif', 'noto serif'],
  },
  {
    id: 'merriweather',
    label: 'Merriweather',
    category: 'serif',
    cssFamily: makeCssStack('Merriweather', 'serif'),
    avgWidthRatio: 0.505,
    files: {
      regular: 'catalog/merriweather-regular.ttf',
      bold: 'catalog/merriweather-bold.ttf',
      italic: 'catalog/merriweather-italic.ttf',
    },
    aliases: ['merriweather', 'charter', 'bookman', 'bookman old style', 'arvo', 'roboto slab'],
  },
  {
    id: 'lora',
    label: 'Lora',
    category: 'serif',
    cssFamily: makeCssStack('Lora', 'serif'),
    avgWidthRatio: 0.489,
    files: {
      regular: 'catalog/lora-regular.ttf',
      bold: 'catalog/lora-bold.ttf',
      italic: 'catalog/lora-italic.ttf',
    },
    aliases: ['lora', 'georgia', 'cambria', 'gelasio', 'domine'],
  },
  {
    id: 'pt-serif',
    label: 'PT Serif',
    category: 'serif',
    cssFamily: makeCssStack('PT Serif', 'serif'),
    avgWidthRatio: 0.469,
    files: {
      regular: 'catalog/pt-serif-regular.ttf',
      bold: 'catalog/pt-serif-bold.ttf',
      italic: 'catalog/pt-serif-italic.ttf',
    },
    aliases: ['ptserif', 'pt serif', 'century', 'caladea'],
  },
  {
    id: 'libre-baskerville',
    label: 'Libre Baskerville',
    category: 'serif',
    cssFamily: makeCssStack('Libre Baskerville', 'serif'),
    avgWidthRatio: 0.543,
    files: {
      regular: 'catalog/libre-baskerville-regular.ttf',
      bold: 'catalog/libre-baskerville-bold.ttf',
      italic: 'catalog/libre-baskerville-italic.ttf',
    },
    aliases: ['baskerville', 'librebaskerville'],
  },
  {
    id: 'eb-garamond',
    label: 'EB Garamond',
    category: 'serif',
    cssFamily: makeCssStack('EB Garamond', 'serif'),
    avgWidthRatio: 0.41,
    files: {
      regular: 'catalog/eb-garamond-regular.ttf',
      bold: 'catalog/eb-garamond-bold.ttf',
      italic: 'catalog/eb-garamond-italic.ttf',
    },
    aliases: ['garamond', 'ebgaramond', 'eb garamond', 'adobe garamond', 'caslon', 'sabon', 'hoefler'],
  },
  {
    id: 'crimson-pro',
    label: 'Crimson Pro',
    category: 'serif',
    cssFamily: makeCssStack('Crimson Pro', 'serif'),
    avgWidthRatio: 0.42,
    files: {
      regular: 'catalog/crimson-pro-regular.ttf',
      bold: 'catalog/crimson-pro-bold.ttf',
      italic: 'catalog/crimson-pro-italic.ttf',
    },
    aliases: ['crimson', 'crimson pro', 'crimson text', 'minion', 'minion pro', 'palatino', 'palatino linotype', 'book antiqua', 'urw palladio'],
  },
  {
    id: 'source-serif-4',
    label: 'Source Serif 4',
    category: 'serif',
    cssFamily: makeCssStack('Source Serif 4', 'serif'),
    avgWidthRatio: 0.497,
    files: {
      regular: 'catalog/source-serif-4-regular.ttf',
      bold: 'catalog/source-serif-4-bold.ttf',
      italic: 'catalog/source-serif-4-italic.ttf',
    },
    aliases: ['sourceserif', 'source serif'],
  },
  {
    id: 'spectral',
    label: 'Spectral',
    category: 'serif',
    cssFamily: makeCssStack('Spectral', 'serif'),
    avgWidthRatio: 0.465,
    files: {
      regular: 'catalog/spectral-regular.ttf',
      bold: 'catalog/spectral-bold.ttf',
      italic: 'catalog/spectral-italic.ttf',
    },
    aliases: ['spectral'],
  },
  {
    id: 'bitter',
    label: 'Bitter',
    category: 'serif',
    cssFamily: makeCssStack('Bitter', 'serif'),
    avgWidthRatio: 0.483,
    files: {
      regular: 'catalog/bitter-regular.ttf',
      bold: 'catalog/bitter-bold.ttf',
      italic: 'catalog/bitter-italic.ttf',
    },
    aliases: ['bitter', 'rockwell', 'clarendon', 'slab', 'zilla slab', 'museo slab', 'aleo'],
  },

  // ── Math & Academic (10) ──────────────────────────────────────────
  {
    id: 'noto-sans-math',
    label: 'Noto Sans Math',
    category: 'math',
    cssFamily: makeCssStack('Noto Sans Math', 'math'),
    avgWidthRatio: 0.52,
    files: {
      regular: 'math/NotoSansMath-Regular.ttf',
    },
    aliases: ['notosansmath', 'noto sans math', 'fira math', 'sans math'],
  },
  {
    id: 'stix-two-math',
    label: 'STIX Two Math',
    category: 'math',
    cssFamily: makeCssStack('STIX Two Math', 'math'),
    avgWidthRatio: 0.48,
    files: {
      regular: 'math/STIXTwoMath-Regular.ttf',
    },
    aliases: [
      'stixtwomath',
      'stix two math',
      'cambriamath',
      'cambria math',
      'latinmodernmath',
      'lmmath',
      'cmsy',
      'cmex',
      'msam',
      'msbm',
      'symbol',
      'mathematica',
      'asanamath',
    ],
  },
  {
    id: 'stix-two-text',
    label: 'STIX Two Text',
    category: 'math',
    cssFamily: makeCssStack('STIX Two Text', 'math'),
    avgWidthRatio: 0.447,
    files: {
      regular: 'catalog/stix-two-text-regular.ttf',
      bold: 'catalog/stix-two-text-bold.ttf',
      italic: 'catalog/stix-two-text-italic.ttf',
    },
    aliases: [
      'stix',
      'timesnewroman',
      'times new roman',
      'times-roman',
      'times',
      'tnr',
      'nimbusrom',
      'cmr',
      'cmmi',
      'cmbx',
      'cmti',
      'lmroman',
      'computer modern',
      'libertine',
      'libertinus',
    ],
  },
  {
    id: 'cormorant-garamond',
    label: 'Cormorant Garamond',
    category: 'math',
    cssFamily: makeCssStack('Cormorant Garamond', 'math'),
    avgWidthRatio: 0.407,
    files: {
      regular: 'catalog/cormorant-garamond-regular.ttf',
      bold: 'catalog/cormorant-garamond-bold.ttf',
      italic: 'catalog/cormorant-garamond-italic.ttf',
    },
    aliases: ['cormorant', 'didot', 'bodoni'],
  },
  {
    id: 'newsreader',
    label: 'Newsreader',
    category: 'math',
    cssFamily: makeCssStack('Newsreader', 'math'),
    avgWidthRatio: 0.46,
    files: {
      regular: 'catalog/newsreader-regular.ttf',
      bold: 'catalog/newsreader-bold.ttf',
      italic: 'catalog/newsreader-italic.ttf',
    },
    aliases: ['newsreader'],
  },
  {
    id: 'literata',
    label: 'Literata',
    category: 'math',
    cssFamily: makeCssStack('Literata', 'math'),
    avgWidthRatio: 0.489,
    files: {
      regular: 'catalog/literata-regular.ttf',
      bold: 'catalog/literata-bold.ttf',
      italic: 'catalog/literata-italic.ttf',
    },
    aliases: ['literata'],
  },
  {
    id: 'vollkorn',
    label: 'Vollkorn',
    category: 'math',
    cssFamily: makeCssStack('Vollkorn', 'math'),
    avgWidthRatio: 0.455,
    files: {
      regular: 'catalog/vollkorn-regular.ttf',
      bold: 'catalog/vollkorn-bold.ttf',
      italic: 'catalog/vollkorn-italic.ttf',
    },
    aliases: ['vollkorn'],
  },
  {
    id: 'alegreya',
    label: 'Alegreya',
    category: 'math',
    cssFamily: makeCssStack('Alegreya', 'math'),
    avgWidthRatio: 0.418,
    files: {
      regular: 'catalog/alegreya-regular.ttf',
      bold: 'catalog/alegreya-bold.ttf',
      italic: 'catalog/alegreya-italic.ttf',
    },
    aliases: ['alegreya'],
  },
  {
    id: 'cardo',
    label: 'Cardo',
    category: 'math',
    cssFamily: makeCssStack('Cardo', 'math'),
    avgWidthRatio: 0.459,
    files: {
      regular: 'catalog/cardo-regular.ttf',
      bold: 'catalog/cardo-bold.ttf',
      italic: 'catalog/cardo-italic.ttf',
    },
    aliases: ['cardo', 'bembo'],
  },
  {
    id: 'old-standard-tt',
    label: 'Old Standard TT',
    category: 'math',
    cssFamily: makeCssStack('Old Standard TT', 'math'),
    avgWidthRatio: 0.47,
    files: {
      regular: 'catalog/old-standard-tt-regular.ttf',
      bold: 'catalog/old-standard-tt-bold.ttf',
      italic: 'catalog/old-standard-tt-italic.ttf',
    },
    aliases: ['oldstandard', 'old standard'],
  },

  // ── Monospace & Code (10) ─────────────────────────────────────────
  {
    id: 'noto-sans-mono',
    label: 'Noto Sans Mono',
    category: 'mono',
    cssFamily: makeCssStack('Noto Sans Mono', 'mono'),
    avgWidthRatio: 0.6,
    files: {
      regular: 'NotoSansMono-Regular.ttf',
      bold: 'NotoSansMono-Bold.ttf',
    },
    aliases: ['notosansmono', 'noto sans mono'],
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    category: 'mono',
    cssFamily: makeCssStack('JetBrains Mono', 'mono'),
    avgWidthRatio: 0.6,
    files: {
      regular: 'catalog/jetbrains-mono-regular.ttf',
      bold: 'catalog/jetbrains-mono-bold.ttf',
      italic: 'catalog/jetbrains-mono-italic.ttf',
    },
    aliases: ['jetbrains', 'menlo', 'sfmono', 'sf mono', 'monaco'],
  },
  {
    id: 'fira-code',
    label: 'Fira Code',
    category: 'mono',
    cssFamily: makeCssStack('Fira Code', 'mono'),
    avgWidthRatio: 0.6,
    files: {
      regular: 'catalog/fira-code-regular.ttf',
      bold: 'catalog/fira-code-bold.ttf',
    },
    aliases: ['firacode', 'fira code', 'firamono', 'fira mono'],
  },
  {
    id: 'source-code-pro',
    label: 'Source Code Pro',
    category: 'mono',
    cssFamily: makeCssStack('Source Code Pro', 'mono'),
    avgWidthRatio: 0.6,
    files: {
      regular: 'catalog/source-code-pro-regular.ttf',
      bold: 'catalog/source-code-pro-bold.ttf',
      italic: 'catalog/source-code-pro-italic.ttf',
    },
    aliases: ['sourcecodepro', 'source code'],
  },
  {
    id: 'ibm-plex-mono',
    label: 'IBM Plex Mono',
    category: 'mono',
    cssFamily: makeCssStack('IBM Plex Mono', 'mono'),
    avgWidthRatio: 0.6,
    files: {
      regular: 'catalog/ibm-plex-mono-regular.ttf',
      bold: 'catalog/ibm-plex-mono-bold.ttf',
      italic: 'catalog/ibm-plex-mono-italic.ttf',
    },
    aliases: ['ibmplexmono', 'ibm plex mono', 'plex mono'],
  },
  {
    id: 'roboto-mono',
    label: 'Roboto Mono',
    category: 'mono',
    cssFamily: makeCssStack('Roboto Mono', 'mono'),
    avgWidthRatio: 0.6,
    files: {
      regular: 'catalog/roboto-mono-regular.ttf',
      bold: 'catalog/roboto-mono-bold.ttf',
      italic: 'catalog/roboto-mono-italic.ttf',
    },
    aliases: ['robotomono', 'roboto mono'],
  },
  {
    id: 'space-mono',
    label: 'Space Mono',
    category: 'mono',
    cssFamily: makeCssStack('Space Mono', 'mono'),
    avgWidthRatio: 0.612,
    files: {
      regular: 'catalog/space-mono-regular.ttf',
      bold: 'catalog/space-mono-bold.ttf',
      italic: 'catalog/space-mono-italic.ttf',
    },
    aliases: ['spacemono', 'space mono'],
  },
  {
    id: 'inconsolata',
    label: 'Inconsolata',
    category: 'mono',
    cssFamily: makeCssStack('Inconsolata', 'mono'),
    avgWidthRatio: 0.5,
    files: {
      regular: 'catalog/inconsolata-regular.ttf',
      bold: 'catalog/inconsolata-bold.ttf',
    },
    aliases: ['inconsolata', 'consolas', 'lucida console'],
  },
  {
    id: 'ubuntu-mono',
    label: 'Ubuntu Mono',
    category: 'mono',
    cssFamily: makeCssStack('Ubuntu Mono', 'mono'),
    avgWidthRatio: 0.5,
    files: {
      regular: 'catalog/ubuntu-mono-regular.ttf',
      bold: 'catalog/ubuntu-mono-bold.ttf',
      italic: 'catalog/ubuntu-mono-italic.ttf',
    },
    aliases: ['ubuntumono', 'ubuntu mono', 'dejavu sans mono'],
  },
  {
    id: 'courier-prime',
    label: 'Courier Prime',
    category: 'mono',
    cssFamily: makeCssStack('Courier Prime', 'mono'),
    avgWidthRatio: 0.6,
    files: {
      regular: 'catalog/courier-prime-regular.ttf',
      bold: 'catalog/courier-prime-bold.ttf',
      italic: 'catalog/courier-prime-italic.ttf',
    },
    aliases: ['courier', 'cmtt', 'nimbusmono', 'typewriter'],
  },

  // ── Display & Headings (10) ───────────────────────────────────────
  {
    id: 'playfair-display',
    label: 'Playfair Display',
    category: 'display',
    cssFamily: makeCssStack('Playfair Display', 'serif'),
    avgWidthRatio: 0.462,
    files: {
      regular: 'catalog/playfair-display-regular.ttf',
      bold: 'catalog/playfair-display-bold.ttf',
      italic: 'catalog/playfair-display-italic.ttf',
    },
    aliases: ['playfair', 'playfair display', 'abril', 'prata', 'yeseva', 'dm serif', 'dm serif display'],
  },
  {
    id: 'oswald',
    label: 'Oswald',
    category: 'display',
    cssFamily: makeCssStack('Oswald', 'display'),
    avgWidthRatio: 0.386,
    files: {
      regular: 'catalog/oswald-regular.ttf',
      bold: 'catalog/oswald-bold.ttf',
    },
    aliases: ['oswald', 'impact', 'din condensed', 'franklin gothic', 'anton', 'barlow condensed', 'roboto condensed'],
  },
  {
    id: 'raleway',
    label: 'Raleway',
    category: 'display',
    cssFamily: makeCssStack('Raleway', 'display'),
    avgWidthRatio: 0.489,
    files: {
      regular: 'catalog/raleway-regular.ttf',
      bold: 'catalog/raleway-bold.ttf',
      italic: 'catalog/raleway-italic.ttf',
    },
    aliases: ['raleway'],
  },
  {
    id: 'space-grotesk',
    label: 'Space Grotesk',
    category: 'display',
    cssFamily: makeCssStack('Space Grotesk', 'display'),
    avgWidthRatio: 0.514,
    files: {
      regular: 'catalog/space-grotesk-regular.ttf',
      bold: 'catalog/space-grotesk-bold.ttf',
    },
    aliases: ['spacegrotesk', 'space grotesk'],
  },
  {
    id: 'outfit',
    label: 'Outfit',
    category: 'display',
    cssFamily: makeCssStack('Outfit', 'display'),
    avgWidthRatio: 0.464,
    files: {
      regular: 'catalog/outfit-regular.ttf',
      bold: 'catalog/outfit-bold.ttf',
    },
    aliases: ['outfit', 'futura', 'avenir', 'jost', 'league spartan'],
  },
  {
    id: 'manrope',
    label: 'Manrope',
    category: 'display',
    cssFamily: makeCssStack('Manrope', 'display'),
    avgWidthRatio: 0.481,
    files: {
      regular: 'catalog/manrope-regular.ttf',
      bold: 'catalog/manrope-bold.ttf',
    },
    aliases: ['manrope'],
  },
  {
    id: 'cinzel',
    label: 'Cinzel',
    category: 'display',
    cssFamily: makeCssStack('Cinzel', 'serif'),
    avgWidthRatio: 0.556,
    files: {
      regular: 'catalog/cinzel-regular.ttf',
      bold: 'catalog/cinzel-bold.ttf',
    },
    aliases: ['cinzel', 'cinzel decorative', 'trajan', 'trajan pro', 'felix titling', 'marcellus', 'forum'],
  },
  {
    id: 'bebas-neue',
    label: 'Bebas Neue',
    category: 'display',
    cssFamily: makeCssStack('Bebas Neue', 'display'),
    avgWidthRatio: 0.353,
    files: {
      regular: 'catalog/bebas-neue-regular.ttf',
    },
    aliases: ['bebas'],
  },
  {
    id: 'archivo',
    label: 'Archivo',
    category: 'display',
    cssFamily: makeCssStack('Archivo', 'display'),
    avgWidthRatio: 0.466,
    files: {
      regular: 'catalog/archivo-regular.ttf',
      bold: 'catalog/archivo-bold.ttf',
      italic: 'catalog/archivo-italic.ttf',
    },
    aliases: ['archivo', 'grotesk'],
  },
  {
    id: 'fraunces',
    label: 'Fraunces',
    category: 'display',
    cssFamily: makeCssStack('Fraunces', 'serif'),
    avgWidthRatio: 0.495,
    files: {
      regular: 'catalog/fraunces-regular.ttf',
      bold: 'catalog/fraunces-bold.ttf',
      italic: 'catalog/fraunces-italic.ttf',
    },
    aliases: ['fraunces', 'cooper', 'windsor'],
  },

  // ── Handwriting & Script (10) ─────────────────────────────────────
  {
    id: 'caveat',
    label: 'Caveat',
    category: 'handwriting',
    cssFamily: makeCssStack('Caveat', 'handwriting'),
    avgWidthRatio: 0.359,
    files: {
      regular: 'catalog/caveat-regular.ttf',
      bold: 'catalog/caveat-bold.ttf',
    },
    aliases: ['caveat', 'handwriting'],
  },
  {
    id: 'dancing-script',
    label: 'Dancing Script',
    category: 'handwriting',
    cssFamily: makeCssStack('Dancing Script', 'handwriting'),
    avgWidthRatio: 0.389,
    files: {
      regular: 'catalog/dancing-script-regular.ttf',
      bold: 'catalog/dancing-script-bold.ttf',
    },
    aliases: ['dancingscript', 'dancing script', 'brush script'],
  },
  {
    id: 'great-vibes',
    label: 'Great Vibes',
    category: 'handwriting',
    cssFamily: makeCssStack('Great Vibes', 'handwriting'),
    avgWidthRatio: 0.317,
    files: {
      regular: 'catalog/great-vibes-regular.ttf',
    },
    aliases: ['greatvibes', 'great vibes', 'snell', 'snell roundhand', 'alex brush', 'allura', 'edwardian'],
  },
  {
    id: 'pacifico',
    label: 'Pacifico',
    category: 'handwriting',
    cssFamily: makeCssStack('Pacifico', 'handwriting'),
    avgWidthRatio: 0.439,
    files: {
      regular: 'catalog/pacifico-regular.ttf',
    },
    aliases: ['pacifico'],
  },
  {
    id: 'patrick-hand',
    label: 'Patrick Hand',
    category: 'handwriting',
    cssFamily: makeCssStack('Patrick Hand', 'handwriting'),
    avgWidthRatio: 0.378,
    files: {
      regular: 'catalog/patrick-hand-regular.ttf',
    },
    aliases: ['patrickhand', 'patrick hand', 'comic sans', 'comic', 'chalkboard', 'marker felt'],
  },
  {
    id: 'kalam',
    label: 'Kalam',
    category: 'handwriting',
    cssFamily: makeCssStack('Kalam', 'handwriting'),
    avgWidthRatio: 0.457,
    files: {
      regular: 'catalog/kalam-regular.ttf',
      bold: 'catalog/kalam-bold.ttf',
    },
    aliases: ['kalam'],
  },
  {
    id: 'courgette',
    label: 'Courgette',
    category: 'handwriting',
    cssFamily: makeCssStack('Courgette', 'handwriting'),
    avgWidthRatio: 0.469,
    files: {
      regular: 'catalog/courgette-regular.ttf',
    },
    aliases: ['courgette'],
  },
  {
    id: 'sacramento',
    label: 'Sacramento',
    category: 'handwriting',
    cssFamily: makeCssStack('Sacramento', 'handwriting'),
    avgWidthRatio: 0.381,
    files: {
      regular: 'catalog/sacramento-regular.ttf',
    },
    aliases: ['sacramento'],
  },
  {
    id: 'marck-script',
    label: 'Marck Script',
    category: 'handwriting',
    cssFamily: makeCssStack('Marck Script', 'handwriting'),
    avgWidthRatio: 0.419,
    files: {
      regular: 'catalog/marck-script-regular.ttf',
    },
    aliases: ['marckscript', 'marck script'],
  },
  {
    id: 'amatic-sc',
    label: 'Amatic SC',
    category: 'handwriting',
    cssFamily: makeCssStack('Amatic SC', 'handwriting'),
    avgWidthRatio: 0.29,
    files: {
      regular: 'catalog/amatic-sc-regular.ttf',
      bold: 'catalog/amatic-sc-bold.ttf',
    },
    aliases: ['amatic'],
  },
];

const FONT_MAP = new Map<string, FontDefinition>(
  FONT_CATALOG.map((def) => [def.id, def]),
);

const LEGACY_MAP: Record<string, CatalogFontId> = {
  sans: 'noto-sans',
  serif: 'noto-serif',
  mono: 'noto-sans-mono',
};

export function normalizeFontId(family?: FontFamily): CatalogFontId {
  if (!family) return 'noto-sans';
  if (family in LEGACY_MAP) return LEGACY_MAP[family];
  if (FONT_MAP.has(family)) return family as CatalogFontId;
  return 'noto-sans';
}

export function resolveFontDefinition(family?: FontFamily): FontDefinition {
  const id = normalizeFontId(family);
  return FONT_MAP.get(id) ?? FONT_CATALOG[0];
}

export function getCssFontFamily(family?: FontFamily): string {
  return resolveFontDefinition(family).cssFamily;
}

// Vite resolves every local TTF asset URL at build time (100% offline, zero CDN)
const FONT_ASSET_URLS = import.meta.glob('../assets/fonts/**/*.ttf', {
  query: '?url',
  import: 'default',
  eager: true,
}) as Record<string, string>;

export function resolveFontRelativeFile(
  family: FontFamily,
  bold = false,
  italic = false,
): string {
  const def = resolveFontDefinition(family);
  if (bold && italic && def.files.boldItalic) return def.files.boldItalic;
  if (bold && def.files.bold) return def.files.bold;
  if (italic && def.files.italic) return def.files.italic;
  return def.files.regular;
}

export function resolveFontAssetUrl(
  family: FontFamily,
  bold = false,
  italic = false,
): string {
  const rel = resolveFontRelativeFile(family, bold, italic);
  const key = `../assets/fonts/${rel}`;
  return FONT_ASSET_URLS[key] ?? FONT_ASSET_URLS['../assets/fonts/NotoSans-Regular.ttf'] ?? '';
}

const cachedFontBytes = new Map<string, Promise<Uint8Array>>();

export async function loadFontBytes(
  family: FontFamily,
  bold = false,
  italic = false,
): Promise<Uint8Array> {
  const rel = resolveFontRelativeFile(family, bold, italic);
  let promise = cachedFontBytes.get(rel);
  if (!promise) {
    promise = (async () => {
      const url = FONT_ASSET_URLS[`../assets/fonts/${rel}`];
      if (url && typeof fetch === 'function' && !url.startsWith('/@fs/') && typeof window !== 'undefined') {
        const res = await fetch(url);
        if (res.ok) {
          return new Uint8Array(await res.arrayBuffer());
        }
      }
      // Node / Vitest local disk fallback
      if (typeof process !== 'undefined' && process.versions?.node) {
        const fsMod = await import('node:fs');
        const pathMod = await import('node:path');
        const diskPath = pathMod.resolve(process.cwd(), 'src/assets/fonts', rel);
        return new Uint8Array(fsMod.readFileSync(diskPath));
      }
      if (url) {
        const res = await fetch(url);
        if (res.ok) {
          return new Uint8Array(await res.arrayBuffer());
        }
      }
      throw new Error(`Failed to load bundled local font ${rel}`);
    })();
    cachedFontBytes.set(rel, promise);
  }
  return promise;
}
