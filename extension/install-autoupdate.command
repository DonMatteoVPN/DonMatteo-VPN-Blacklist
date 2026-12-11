#!/bin/bash
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
HOST_NAME="com.donmatteo.vpnblacklist.updater"
EXT_ID="ijgdapkbdamnefboageaamjeejdpffhd"
HOST_DIR="$HOME/Library/Application Support/DonMatteo-VPN-Blacklist-Updater"

echo "============================================================================"
echo "  DonMatteo Eco System — Подключение 1-клик автообновления (macOS v5.3.1)"
echo "============================================================================"
mkdir -p "$HOST_DIR"
cp "$SCRIPT_DIR/native-updater/mac-host.sh" "$HOST_DIR/host.sh"
chmod +x "$HOST_DIR/host.sh"

python3 - "$HOST_DIR/config.json" "$SCRIPT_DIR" << 'PY'
import sys, json
with open(sys.argv[1], "w", encoding="utf-8") as f:
    json.dump({"extensionDir": sys.argv[2]}, f, indent=2)
PY

for BROWSER_DIR in \
  "$HOME/Library/Application Support/Google/Chrome" \
  "$HOME/Library/Application Support/BraveSoftware/Brave-Browser" \
  "$HOME/Library/Application Support/Microsoft Edge" \
  "$HOME/Library/Application Support/Chromium" \
  "$HOME/Library/Application Support/Vivaldi" \
  "$HOME/Library/Application Support/Yandex/YandexBrowser"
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

echo "[Test] Checking Native Messaging bridge..."
python3 - "$HOST_DIR/host.sh" << 'PY'
import sys, struct, subprocess, json
p = subprocess.Popen([sys.argv[1]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
msg = b'{"action":"ping"}'
p.stdin.write(struct.pack("<I", len(msg)) + msg)
p.stdin.close()
hdr = p.stdout.read(4)
if len(hdr) != 4:
    raise SystemExit("PING FAILED: " + p.stderr.read().decode("utf-8", "ignore"))
resp = json.loads(p.stdout.read(struct.unpack("<I", hdr)[0]).decode("utf-8"))
print("[OK] Live PING passed:", resp)
if not resp.get("ok"):
    raise SystemExit(1)
PY

echo ""
echo "[OK] Мост автообновления установлен и проверен (работает из любой папки)!"
echo "Папка расширения: $SCRIPT_DIR"
echo ""
read -n 1 -s -r -p "Нажмите любую клавишу для выхода..."
echo ""
