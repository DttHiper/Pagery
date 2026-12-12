# Pagery (v1.4.3)

[![Release](https://img.shields.io/github/v/release/DttHiper/Pagery?color=6366f1&label=Release)](https://github.com/DttHiper/Pagery/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/DttHiper/Pagery/total?color=4f46e5&label=Downloads)](https://github.com/DttHiper/Pagery/releases)
[![License](https://img.shields.io/github/license/DttHiper/Pagery?color=10b981&label=License)](./LICENSE)
![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-1e293b)
![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=111827)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Offline](https://img.shields.io/badge/Privacy-100%25%20Local%20%26%20Offline-0f766e)

**Pagery** is an open-source, 100% local, offline desktop PDF editor built with **Tauri v2 (Rust)**, **React**, **TypeScript**, **Vite**, and **Tailwind CSS**. Every PDF operation — viewing, editing, signing, merging, and exporting — executes completely offline on your machine with zero cloud uploads and zero telemetry.

[Türkçe Dokümantasyon (README.tr.md)](./README.tr.md)

---

## Features

- **High-DPI Viewer & Navigation**
  - Open PDFs via native file picker (`Ctrl/Cmd+O`) or drag-and-drop onto the window.
  - Sharp `devicePixelRatio`-aware rendering powered by a locally bundled `pdfjs-dist` worker.
  - Smooth, cursor-anchored zoom controls (`-`, `+`, Fit Width, Fit Page, native trackpad pinch-to-zoom & `Ctrl/Cmd + Wheel` with zero-flicker HiDPI re-rendering), smooth scrolling, page counter, and collapsible thumbnail sidebar.
  - Graceful, localized error handling for password-protected or corrupted PDFs.
- **Page Management (`pdf-lib`)**
  - Drag-and-drop page reordering in the thumbnail sidebar.
  - Rotate pages (`90° CW` / `90° CCW`), duplicate pages, delete pages, extract selected pages to a new PDF, and merge/insert another local PDF.
- **Editing & Annotation Tools**
  - **Select (`V`)**: Select, drag, resize, edit properties, or delete (`Delete` / `Backspace`) placed objects.
  - **Text Box (`T`) & 60 Studio Fonts**: Add UTF-8 text (including Turkish characters `ğ ş ı İ ö ü ç`) and Unicode mathematical expressions using **60 locally bundled open-source fonts** across 6 categories (**Sans**, **Serif**, **Math & Academic**, **Monospace**, **Display**, **Handwriting** — 10 fonts each), searchable font picker with recent history, quick **Math & Symbols** insertion bar, configurable size, bold, italic, color, alignment, and optional opaque background patch.
  - **Direct PDF Text Edit (`E` or Double-Click in `V`)**: Click existing PDF text (or double-click in Select mode) to automatically match the exact or closest bundled font across all 60 studio fonts (via embedded PDF font metadata + 2-stage pixel-level visual font matching), bold/italic style, text alignment (`left` / `center` / `right`), calibrated baseline & size (with a precision slider + stepper control and zero vertical jump between editing, preview, and PDF export), and ink color. Inline superscripts, subscripts, and combining vector overlines (`𝑥² + 5𝑦² = 20`, `M₁`, `𝑎̅`) merge seamlessly into editable runs, while dragging across vector equations/images edits non-text regions and rewrites the PDF content stream directly via Rust (`lopdf`) on export. For scanned, image-only, or rasterized slide-deck PDFs (such as NotebookLM exports), Pagery pre-scans visible pages in the background using dual-pass offline OS OCR (**Apple Vision** Accurate + Fast on macOS, **Windows Media OCR** on Windows) combined with a local visual line-recovery, mixed prose+math repairer, and mathematical formula recognizer (`∀ ∃ ε ⟹ |xₙ - xₘ| ∑ ∫ √ ∞ ℝ ℕ ℤ`). Per-run glyph fallback via **Noto Sans Math** and **STIX Two Math** extends math symbol coverage. Available glyphs depend on the bundled fonts.
  - **Highlight (`H`) & Shapes (`R`)**: Semi-transparent highlighter, rectangle, line, arrow, and opaque whiteout box. **Whiteout only covers content visually. The underlying text can still be searched or copied.**
  - **Draw (`P`) & Signature (`S`)**: Smooth freehand pen tool and Signature Studio (draw with mouse/trackpad or import a local PNG) with local persistence across documents.
- **Accurate Export & Compression**
  - **Non-destructive editing & Undo/Redo**: `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` across page and annotation edits; changes are baked into the PDF only on Save/Export (`Ctrl/Cmd+S` / `Ctrl/Cmd+Shift+S`).
  - **Rotation & CropBox aware export**: Accurate top-left UI to bottom-left PDF coordinate mapping for `0°`, `90°`, `180°`, and `270°` rotated pages and non-zero CropBox offsets.
  - **Compress Export**: Local rasterize-and-downscale JPEG export with adjustable quality slider to shrink large scanned PDFs.
- **UI/UX, Localization & Updates**
  - Redesigned studio workspace featuring a quiet top action header, dedicated left vertical tool rail, bottom page-navigation and zoom status bar, asymmetric editorial welcome screen, and native `<dialog>` modals.
  - Matte-graphite Dark Mode (default) and archival-paper Light Mode with a proofing-vermilion accent and keyboard-accessible focus states.
  - Instant **English (`en`)** and **Turkish (`tr`)** language switcher, including native menus.
  - Built-in in-app auto-updater on startup (with **Update Now** automatic download, install & relaunch with live download/install progress bar, **Remind Me Later**, and **Skip This Version**) plus **Check for Updates…** in the native application menu.
  - The compact update dialog shows what changed, using the GitHub release page when the API rate limit is reached.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + O` | Open PDF |
| `Ctrl/Cmd + S` | Save PDF |
| `Ctrl/Cmd + Shift + S` | Save PDF As |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` / `Ctrl/Cmd + Y` | Redo |
| `Ctrl/Cmd + Wheel` | Zoom in / out |
| `Ctrl/Cmd + +` / `-` | Zoom in / out |
| `Ctrl/Cmd + 0` | Fit Width |
| `V` | Select tool |
| `T` | Text Box tool |
| `E` | Smart Text Edit tool |
| `H` | Highlight tool |
| `R` | Active Shape tool (Rectangle / Line / Arrow / Whiteout) |
| `P` | Freehand Draw tool |
| `S` | Signature tool |
| `Delete` / `Backspace` | Delete selected annotation |
| `Esc` | Deselect & return to Select tool |

---

## Tech Stack

- **Desktop Shell**: Tauri v2 (Rust) with `@tauri-apps/plugin-dialog` & `@tauri-apps/plugin-fs`
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react`
- **PDF Rendering**: `pdfjs-dist` (locally bundled worker and standard PDF fonts)
- **PDF Manipulation & Export**: `pdf-lib` + `@pdf-lib/fontkit` with 60 locally bundled SIL OFL 1.1 static `.ttf` fonts (including `NotoSansMath-Regular.ttf` and `STIXTwoMath-Regular.ttf` for Unicode math fallback)

---

## Local Development & Desktop Build

### Prerequisites

- **Node.js** (v20+) & **npm**
- **Rust** toolchain (`rustc`, `cargo`) and Tauri v2 platform prerequisites

The macOS script builds a universal app for Apple Silicon and Intel using both Rust targets. The Windows cross-build on macOS requires MinGW-w64 (`brew install mingw-w64`).

### Commands

```bash
# Install frontend dependencies
npm install

# Run in Tauri desktop dev mode
npm run tauri dev

# Type-check & run unit/integration tests
npx tsc --noEmit
npm test
npm run build

# Run Rust backend tests & clippy
(cd src-tauri && cargo test && cargo clippy -- -D warnings)

# Build production desktop release artifacts locally (outputs Pagery.app, Pagery.dmg, and Pagery-Windows-x64.zip in repo root)
bash scripts/build_macos.sh
bash scripts/build_windows.sh

# Or build directly with Tauri CLI for your current OS
npm run tauri build
```

> **Note**: Synthetic test PDFs (multi-page Turkish UTF-8, rotated pages, image-only, corrupted) can be generated into `test-pdfs/` with:
> ```bash
> node scripts/generate-test-pdfs.mjs
> ```

---

## Project Structure

```text
Pagery/
├── LICENSE
├── README.md
├── README.tr.md
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── scripts/
│   ├── build_macos.sh
│   ├── build_windows.sh
│   └── generate-test-pdfs.mjs
├── src/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   ├── vite-env.d.ts
│   ├── assets/
│   │   └── fonts/
│   │       ├── NotoSans-*.ttf / NotoSerif-*.ttf / NotoSansMono-*.ttf
│   │       ├── math/
│   │       │   ├── NotoSansMath-Regular.ttf
│   │       │   └── STIXTwoMath-Regular.ttf
│   │       ├── catalog/                  # 55 curated SIL OFL 1.1 static TTF families
│   │       └── OFL.txt
│   ├── styles/
│   │   └── fonts.css
│   ├── components/
│   │   ├── AnnotationOverlay.tsx
│   │   ├── CompressModal.tsx
│   │   ├── DocumentViewer.tsx
│   │   ├── FontPicker.tsx
│   │   ├── MathSymbolBar.tsx
│   │   ├── ModalDialog.tsx
│   │   ├── PageCanvas.tsx
│   │   ├── PageryMark.tsx
│   │   ├── PropertiesPanel.tsx
│   │   ├── SignatureModal.tsx
│   │   ├── StatusBar.tsx
│   │   ├── ThumbnailSidebar.tsx
│   │   ├── ToastBanner.tsx
│   │   ├── ToolRail.tsx
│   │   ├── TopToolbar.tsx
│   │   ├── UpdateModal.tsx
│   │   └── WelcomeScreen.tsx
│   ├── i18n/
│   │   ├── en.json
│   │   ├── tr.json
│   │   └── index.tsx
│   ├── lib/
│   │   ├── __tests__/
│   │   │   ├── documentReducer.test.ts
│   │   │   ├── mathOcrAndFonts.test.ts
│   │   │   ├── pdfCoordinates.test.ts
│   │   │   ├── pdfExportIntegration.test.ts
│   │   │   ├── pdfViewer.test.ts
│   │   │   ├── textEditHelpers.test.ts
│   │   │   └── zoomUtils.test.ts
│   │   ├── fontCatalog.ts
│   │   ├── fontMatcher.ts
│   │   ├── mathOcrEngine.ts
│   │   ├── pdfCoordinates.ts
│   │   ├── pdfExporter.ts
│   │   ├── pdfViewer.ts
│   │   ├── platform.ts
│   │   ├── textEditHelpers.ts
│   │   └── zoomUtils.ts
│   ├── store/
│   │   └── documentReducer.ts
│   └── types/
│       └── pdf.ts
└── src-tauri/
    ├── Cargo.toml
    ├── Cargo.lock
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/
    │   └── default.json
    ├── icons/
    └── src/
        ├── main.rs
        ├── lib.rs
        ├── ocr_macos.m
        └── commands/
            ├── mod.rs
            ├── files.rs
            ├── ocr.rs
            ├── pdf_edit.rs
            ├── signatures.rs
            └── updater.rs
```

---

## License

MIT License — see [LICENSE](./LICENSE).
