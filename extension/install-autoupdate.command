#!/bin/bash
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HOST_NAME="com.donmatteo.vpnblacklist.updater"
EXT_ID="ijgdapkbdamnefboageaamjeejdpffhd"
ZIP_URL="https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip"
HOST_DIR="$HOME/Library/Application Support/DonMatteo-VPN-Blacklist-Updater"

echo "============================================================================"
echo "  DonMatteo Eco System — Подключение 1-клик автообновления (macOS)"
echo "============================================================================"
mkdir -p "$HOST_DIR"
cp "$SCRIPT_DIR/native-updater/mac-host.sh" "$HOST_DIR/host.sh"
cp "$SCRIPT_DIR/native-updater/mac-update.sh" "$HOST_DIR/update.sh"

python3 - "$HOST_DIR/update.sh" "$SCRIPT_DIR" "$ZIP_URL" << 'PY'
import sys
p, ext_dir, zip_url = sys.argv[1], sys.argv[2], sys.argv[3]
with open(p, "r", encoding="utf-8") as f:
    s = f.read()
s = s.replace("__EXT_DIR__", ext_dir).replace("https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip", zip_url)
with open(p, "w", encoding="utf-8") as f:
    f.write(s)
PY

chmod +x "$HOST_DIR/host.sh" "$HOST_DIR/update.sh"

for BROWSER_DIR in \
  "$HOME/Library/Application Support/Google/Chrome" \
  "$HOME/Library/Application Support/BraveSoftware/Brave-Browser" \
  "$HOME/Library/Application Support/Microsoft Edge" \
  "$HOME/Library/Application Support/Chromium" \
  "$HOME/Library/Application Support/Vivaldi"
do
  TARGET_NM="$BROWSER_DIR/NativeMessagingHosts"
  mkdir -p "$TARGET_NM"
  cat << EOF > "$TARGET_NM/$HOST_NAME.json"
{
  "name": "$HOST_NAME",
  "description": "DonMatteo VPN Blacklist 1-Click Auto-Updater",
  "path": "$HOST_DIR/host.sh",
  "type": "stdio",
  "allowed_origins": [
    "chrome-extension://$EXT_ID/"
  ]
}
EOF
done

echo ""
echo "[OK] Мост 1-клик автообновления установлен для Mac!"
echo "Папка расширения: $SCRIPT_DIR"
echo "Обновите расширение в браузере (кнопка ↻) и нажмите «⚡ Обновить сейчас»."
echo ""
read -n 1 -s -r -p "Нажмите любую клавишу для выхода..."
echo ""
