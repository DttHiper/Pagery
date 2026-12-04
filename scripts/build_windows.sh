#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

TARGET="x86_64-pc-windows-gnu"

if ! rustup target list --installed | grep -qx "$TARGET"; then
  echo "==> Installing Rust target $TARGET..."
  rustup target add "$TARGET"
fi

if ! command -v x86_64-w64-mingw32-gcc >/dev/null 2>&1; then
  echo "Error: x86_64-w64-mingw32-gcc not found. Install mingw-w64 (e.g. 'brew install mingw-w64')." >&2
  exit 1
fi

export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER="x86_64-w64-mingw32-gcc"

echo "==> Cross-compiling Pagery Windows x64 release binary ($TARGET)..."
npx tauri build --target "$TARGET" --no-bundle

EXE_SOURCE="$ROOT_DIR/src-tauri/target/$TARGET/release/pagery.exe"
if [[ ! -f "$EXE_SOURCE" ]]; then
  echo "Error: Expected binary not found at $EXE_SOURCE" >&2
  exit 1
fi

STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "$STAGE_DIR"' EXIT

cp "$EXE_SOURCE" "$STAGE_DIR/Pagery.exe"

# Include WebView2Loader.dll if present in the build output
WEBVIEW_DLL="$(find "$ROOT_DIR/src-tauri/target/$TARGET/release" -name "WebView2Loader.dll" -path "*/x64/*" 2>/dev/null | head -n 1 || true)"
if [[ -z "$WEBVIEW_DLL" ]]; then
  WEBVIEW_DLL="$(find "$ROOT_DIR/src-tauri/target/$TARGET/release" -name "WebView2Loader.dll" 2>/dev/null | head -n 1 || true)"
fi
if [[ -n "$WEBVIEW_DLL" && -f "$WEBVIEW_DLL" ]]; then
  cp "$WEBVIEW_DLL" "$STAGE_DIR/WebView2Loader.dll"
  echo "==> Included WebView2Loader.dll from $WEBVIEW_DLL"
fi

ZIP_OUT="$ROOT_DIR/Pagery-Windows-x64.zip"
rm -f "$ZIP_OUT"
(cd "$STAGE_DIR" && zip -q -r "$ZIP_OUT" .)

echo "==> Created $ZIP_OUT ($(du -h "$ZIP_OUT" | awk '{print $1}'))"
