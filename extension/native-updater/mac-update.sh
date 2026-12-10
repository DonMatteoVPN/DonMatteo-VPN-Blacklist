#!/bin/bash
set -e
EXT_DIR="__EXT_DIR__"
ZIP_URL="https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip"
TMP_ZIP="$(mktemp /tmp/dm-ext-XXXXXX.zip)"
TMP_DIR="$(mktemp -d /tmp/dm-ext-XXXXXX)"
trap 'rm -f "$TMP_ZIP"; rm -rf "$TMP_DIR"' EXIT

curl -fsSL "$ZIP_URL" -o "$TMP_ZIP"
unzip -q -o "$TMP_ZIP" -d "$TMP_DIR"

SRC="$TMP_DIR"
if [ ! -f "$SRC/manifest.json" ]; then
  SUB=$(find "$TMP_DIR" -maxdepth 3 -name "manifest.json" -print -quit)
  [ -n "$SUB" ] && SRC="$(dirname "$SUB")"
fi
[ -f "$SRC/manifest.json" ]

cp -R "$SRC"/. "$EXT_DIR"/
if [ -f "$EXT_DIR/native-updater/mac-update.sh" ]; then
  cp "$EXT_DIR/native-updater/mac-update.sh" "$(cd "$(dirname "$0")" && pwd)/update.sh"
fi
chmod +x "$(cd "$(dirname "$0")" && pwd)/update.sh" "$(cd "$(dirname "$0")" && pwd)/host.sh" 2>/dev/null || true

VER=$(node -e "console.log(require('$EXT_DIR/manifest.json').version)" 2>/dev/null || echo "updated")
printf '{"ok":true,"version":"%s"}' "$VER"
