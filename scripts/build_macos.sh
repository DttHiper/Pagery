#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Building Pagery macOS release bundle (.app + .dmg)..."
npm run tauri build -- --bundles app

APP_SOURCE="$ROOT_DIR/src-tauri/target/release/bundle/macos/Pagery.app"
if [[ ! -d "$APP_SOURCE" ]]; then
  echo "Error: Could not find generated Pagery.app at $APP_SOURCE" >&2
  exit 1
fi

rm -rf "$ROOT_DIR/Pagery.app"
cp -R "$APP_SOURCE" "$ROOT_DIR/Pagery.app"

DMG_STAGE="$(mktemp -d "${TMPDIR:-/tmp}/pagery-dmg-stage.XXXXXX")"
trap 'rm -rf "$DMG_STAGE"' EXIT
cp -R "$ROOT_DIR/Pagery.app" "$DMG_STAGE/Pagery.app"
ln -s /Applications "$DMG_STAGE/Applications"

rm -f "$ROOT_DIR/Pagery.dmg"
hdiutil create \
  -volname "Pagery" \
  -srcfolder "$DMG_STAGE" \
  -ov \
  -format UDZO \
  "$ROOT_DIR/Pagery.dmg"

echo "==> Created $ROOT_DIR/Pagery.app ($(du -sh "$ROOT_DIR/Pagery.app" | awk '{print $1}'))"
echo "==> Created $ROOT_DIR/Pagery.dmg ($(du -h "$ROOT_DIR/Pagery.dmg" | awk '{print $1}'))"
