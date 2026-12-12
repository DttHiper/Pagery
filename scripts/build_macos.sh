#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Building Pagery macOS release bundle (.app + .dmg)..."
for target in aarch64-apple-darwin x86_64-apple-darwin; do
  if ! rustup target list --installed | grep -qx "$target"; then
    rustup target add "$target"
  fi
done
npm run tauri build -- --target universal-apple-darwin --bundles app

APP_SOURCE="$ROOT_DIR/src-tauri/target/universal-apple-darwin/release/bundle/macos/Pagery.app"
if [[ ! -d "$APP_SOURCE" ]]; then
  echo "Error: Could not find generated Pagery.app at $APP_SOURCE" >&2
  exit 1
fi

for arch in arm64 x86_64; do
  lipo "$APP_SOURCE/Contents/MacOS/pagery" -verify_arch "$arch"
done
rm -rf "$ROOT_DIR/Pagery.app"
cp -R "$APP_SOURCE" "$ROOT_DIR/Pagery.app"

DMG_STAGE="$(mktemp -d "${TMPDIR:-/tmp}/pagery-dmg-stage.XXXXXX")"
trap 'rm -rf "$DMG_STAGE"' EXIT
mkdir "$DMG_STAGE/source"
cp -R "$ROOT_DIR/Pagery.app" "$DMG_STAGE/source/Pagery.app"
ln -s /Applications "$DMG_STAGE/source/Applications"

if diskutil image create from --help >/dev/null 2>&1; then
  diskutil image create from --volumeName Pagery --format UDZO "$DMG_STAGE/source" "$DMG_STAGE/Pagery.dmg"
else
  hdiutil create -volname Pagery -srcfolder "$DMG_STAGE/source" -format UDZO "$DMG_STAGE/Pagery.dmg"
fi
mv "$DMG_STAGE/Pagery.dmg" "$ROOT_DIR/Pagery.dmg"

echo "==> Created $ROOT_DIR/Pagery.app ($(du -sh "$ROOT_DIR/Pagery.app" | awk '{print $1}'))"
echo "==> Created $ROOT_DIR/Pagery.dmg ($(du -h "$ROOT_DIR/Pagery.dmg" | awk '{print $1}'))"
