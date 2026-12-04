# Pagery (v1.3.6)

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
  - **Text Box (`T`)**: Add UTF-8 text (including Turkish characters `ğ ş ı İ ö ü ç`) using bundled **Noto Sans**, **Noto Serif**, and **Noto Sans Mono** fonts, with configurable family, size, bold, italic, color, alignment, and optional opaque background patch.
  - **Direct PDF Text Edit (`E` or Double-Click in `V`)**: Click existing PDF text (or double-click in Select mode) to detect its font family (Serif/Sans/Mono), bold/italic style, calibrated size, and ink color, edit seamlessly inline with zero character/symbol clipping, drag across vector equations/images to edit non-text regions, and rewrite the PDF content stream directly via Rust (`lopdf`) on export.
  - **Highlight (`H`) & Shapes (`R`)**: Semi-transparent highlighter, rectangle, line, arrow, and solid whiteout/redact box.
  - **Draw (`P`) & Signature (`S`)**: Smooth freehand pen tool and Signature Studio (draw with mouse/trackpad or import a local PNG) with local persistence across documents.
- **Accurate Export & Compression**
  - **Non-destructive editing & Undo/Redo**: `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z` across page and annotation edits; changes are baked into the PDF only on Save/Export (`Ctrl/Cmd+S` / `Ctrl/Cmd+Shift+S`).
  - **Rotation & CropBox aware export**: Accurate top-left UI to bottom-left PDF coordinate mapping for `0°`, `90°`, `180°`, and `270°` rotated pages and non-zero CropBox offsets.
  - **Compress Export**: Local rasterize-and-downscale JPEG export with adjustable quality slider to shrink large scanned PDFs.
- **UI/UX, Localization & Updates**
  - Minimalist studio interface with Dark Mode (default) and Light Mode toggle.
  - Instant **English (`en`)** and **Turkish (`tr`)** language switcher.
  - Built-in in-app auto-updater on startup (with **Update Now** automatic download, install & relaunch with live download/install progress bar, **Remind Me Later**, and **Skip This Version**) plus **Check for Updates...** in the native application menu.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + O` | Open PDF |
| `Ctrl/Cmd + S` | Save PDF |
| `Ctrl/Cmd + Shift + S` | Save PDF As |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` | Redo |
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
- **PDF Rendering**: `pdfjs-dist` (locally bundled worker)
- **PDF Manipulation & Export**: `pdf-lib` + `@pdf-lib/fontkit` with locally bundled SIL OFL 1.1 `NotoSans-Regular.ttf` and `NotoSans-Bold.ttf`

---

## Local Development & Desktop Build

### Prerequisites

- **Node.js** (v20+) & **npm**
- **Rust** toolchain (`rustc`, `cargo`) and Tauri v2 platform prerequisites

### Commands

```bash
# Install frontend dependencies
npm install

# Run in Tauri desktop dev mode
npm run tauri dev

# Type-check & run unit/integration tests
npx tsc --noEmit
npm test

# Run Rust backend tests & clippy
cd src-tauri && cargo test && cargo clippy -- -D warnings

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
│   │       ├── NotoSans-Regular.ttf
│   │       ├── NotoSans-Bold.ttf
│   │       ├── NotoSans-Italic.ttf
│   │       ├── NotoSans-BoldItalic.ttf
│   │       ├── NotoSerif-Regular.ttf
│   │       ├── NotoSerif-Bold.ttf
│   │       ├── NotoSerif-Italic.ttf
│   │       ├── NotoSerif-BoldItalic.ttf
│   │       ├── NotoSansMono-Regular.ttf
│   │       ├── NotoSansMono-Bold.ttf
│   │       └── OFL.txt
│   ├── components/
│   │   ├── AnnotationOverlay.tsx
│   │   ├── CompressModal.tsx
│   │   ├── DocumentViewer.tsx
│   │   ├── PageCanvas.tsx
│   │   ├── PropertiesPanel.tsx
│   │   ├── SignatureModal.tsx
│   │   ├── ThumbnailSidebar.tsx
│   │   ├── ToastBanner.tsx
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
│   │   │   ├── pdfCoordinates.test.ts
│   │   │   ├── pdfExportIntegration.test.ts
│   │   │   ├── pdfViewer.test.ts
│   │   │   ├── textEditHelpers.test.ts
│   │   │   └── zoomUtils.test.ts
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
        └── commands/
            ├── mod.rs
            ├── files.rs
            ├── pdf_edit.rs
            ├── signatures.rs
            └── updater.rs
```

---

## License

MIT License — see [LICENSE](./LICENSE).
