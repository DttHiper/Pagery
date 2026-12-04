#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Building Pagery macOS release bundle (.app + .dmg)..."
npm run tauri build -- --bundles app,dmg

APP_SOURCE="$ROOT_DIR/src-tauri/target/release/bundle/macos/Pagery.app"
if [[ ! -d "$APP_SOURCE" ]]; then
  echo "Error: Could not find generated Pagery.app at $APP_SOURCE" >&2
  exit 1
fi

rm -rf "$ROOT_DIR/Pagery.app"
cp -R "$APP_SOURCE" "$ROOT_DIR/Pagery.app"

DMG_SOURCE="$(ls -t "$ROOT_DIR"/src-tauri/target/release/bundle/dmg/*.dmg 2>/dev/null | head -n 1 || true)"
if [[ -z "$DMG_SOURCE" || ! -f "$DMG_SOURCE" ]]; then
  echo "Error: Could not find generated .dmg in src-tauri/target/release/bundle/dmg/" >&2
  exit 1
fi

cp -f "$DMG_SOURCE" "$ROOT_DIR/Pagery.dmg"
echo "==> Created $ROOT_DIR/Pagery.app ($(du -sh "$ROOT_DIR/Pagery.app" | awk '{print $1}'))"
echo "==> Created $ROOT_DIR/Pagery.dmg ($(du -h "$ROOT_DIR/Pagery.dmg" | awk '{print $1}'))"
