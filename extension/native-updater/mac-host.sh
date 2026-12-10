#!/bin/bash
HOST_DIR="$(cd "$(dirname "$0")" && pwd)"
python3 - "$HOST_DIR/update.sh" << 'PY'
import sys, json, struct, subprocess

GUIDE = (
    "Инструкция для Mac: 1. Скопируйте папку extension в постоянную папку (например, ~/DonMatteo-Extension — не из архива). "
    "2. В Терминале выполните: cd ~/DonMatteo-Extension && chmod +x install-autoupdate.command native-updater/*.sh && ./install-autoupdate.command. "
    "3. Нажмите ↻ на карточке расширения в браузере. "
    "Проверка: внизу расширения загорится зелёный индикатор «1-клик автообновление активно»."
)

script_path = sys.argv[1]
stdin_buf = sys.stdin.buffer
stdout_buf = sys.stdout.buffer

def send_msg(obj):
    data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    stdout_buf.write(struct.pack("<I", len(data)))
    stdout_buf.write(data)
    stdout_buf.flush()

raw_len = stdin_buf.read(4)
if len(raw_len) < 4:
    sys.exit(0)
msg_len = struct.unpack("<I", raw_len)[0]
if msg_len <= 0 or msg_len > 1048576:
    sys.exit(0)
req = json.loads(stdin_buf.read(msg_len).decode("utf-8"))
action = req.get("action")

if action == "ping":
    send_msg({"ok": True, "ready": True})
elif action == "update":
    proc = subprocess.run(["/bin/bash", script_path], capture_output=True, text=True, timeout=60)
    if proc.returncode == 0:
        try:
            out = json.loads(proc.stdout.strip().splitlines()[-1])
            send_msg(out if isinstance(out, dict) else {"ok": True})
        except Exception:
            send_msg({"ok": True})
    else:
        err = (proc.stderr or proc.stdout or "Ошибка обновления").strip()[-220:]
        send_msg({"ok": False, "error": f"{err}. {GUIDE}"})
else:
    send_msg({"ok": False, "error": f"Неизвестная команда. {GUIDE}"})
PY
