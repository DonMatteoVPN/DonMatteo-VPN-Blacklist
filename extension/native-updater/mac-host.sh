#!/bin/bash
HOST_DIR="$(cd "$(dirname "$0")" && pwd)"
python3 - "$HOST_DIR" << 'PY'
import sys, os, json, struct, subprocess, glob, tempfile, shutil, urllib.request, zipfile

HOST_DIR = sys.argv[1]
EXT_ID = "ijgdapkbdamnefboageaamjeejdpffhd"
DEFAULT_URL = "https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/latest/download/DonMatteo-VPN-Blacklist-Chrome.zip"
CONFIG_PATH = os.path.join(HOST_DIR, "config.json")

stdin_buf = sys.stdin.buffer
stdout_buf = sys.stdout.buffer

def send_msg(obj):
    data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    stdout_buf.write(struct.pack("<I", len(data)))
    stdout_buf.write(data)
    stdout_buf.flush()

def find_browser_ext_dirs():
    found = []
    home = os.path.expanduser("~")
    roots = [
        os.path.join(home, "Library/Application Support/Google/Chrome"),
        os.path.join(home, "Library/Application Support/BraveSoftware/Brave-Browser"),
        os.path.join(home, "Library/Application Support/Microsoft Edge"),
        os.path.join(home, "Library/Application Support/Vivaldi"),
        os.path.join(home, "Library/Application Support/Chromium"),
        os.path.join(home, "Library/Application Support/Yandex/YandexBrowser"),
        os.path.join(home, "Library/Application Support/com.operasoftware.Opera"),
    ]
    for root in roots:
        if not os.path.isdir(root):
            continue
        pref_paths = []
        for fn in ("Preferences", "Secure Preferences"):
            p = os.path.join(root, fn)
            if os.path.isfile(p):
                pref_paths.append(p)
        for sub in glob.glob(os.path.join(root, "*")):
            base = os.path.basename(sub)
            if base == "Default" or base.startswith("Profile "):
                for fn in ("Preferences", "Secure Preferences"):
                    p = os.path.join(sub, fn)
                    if os.path.isfile(p):
                        pref_paths.append(p)
        for pf in pref_paths:
            try:
                with open(pf, "r", encoding="utf-8", errors="ignore") as f:
                    raw = f.read()
                if EXT_ID not in raw:
                    continue
                data = json.loads(raw)
                p = data.get("extensions", {}).get("settings", {}).get(EXT_ID, {}).get("path", "")
                if p and os.path.isfile(os.path.join(p, "manifest.json")):
                    norm = os.path.normpath(p)
                    if norm not in found:
                        found.append(norm)
            except Exception:
                pass
    return found

def resolve_target_dirs():
    targets = find_browser_ext_dirs()
    if os.path.isfile(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                cfg = json.load(f)
            d = os.path.normpath(str(cfg.get("extensionDir", "")))
            if d and os.path.isfile(os.path.join(d, "manifest.json")):
                if d not in targets:
                    targets.append(d)
            elif targets:
                with open(CONFIG_PATH, "w", encoding="utf-8") as f:
                    json.dump({"extensionDir": targets[0]}, f, indent=2)
        except Exception:
            pass
    elif targets:
        try:
            with open(CONFIG_PATH, "w", encoding="utf-8") as f:
                json.dump({"extensionDir": targets[0]}, f, indent=2)
        except Exception:
            pass
    return targets

try:
    raw_len = stdin_buf.read(4)
    if len(raw_len) < 4:
        sys.exit(0)
    msg_len = struct.unpack("<I", raw_len)[0]
    if msg_len <= 0 or msg_len > 1048576:
        sys.exit(0)
    req = json.loads(stdin_buf.read(msg_len).decode("utf-8"))
    action = req.get("action")
    targets = resolve_target_dirs()

    if action == "ping":
        if not targets:
            send_msg({"ok": False, "ready": False, "error": "Extension folder not found. Run install-autoupdate.command."})
        else:
            send_msg({"ok": True, "ready": True, "extensionDir": targets[0], "targetCount": len(targets)})
    elif action == "update":
        if not targets:
            send_msg({"ok": False, "error": "Extension folder not found. Run install-autoupdate.command."})
            sys.exit(0)
        url = str(req.get("url") or DEFAULT_URL)
        if not url.startswith("https://github.com/DonMatteoVPN/DonMatteo-VPN-Blacklist/releases/"):
            send_msg({"ok": False, "error": "Invalid release URL"})
            sys.exit(0)
        tmp_dir = tempfile.mkdtemp(prefix="dm-ext-")
        zip_path = os.path.join(tmp_dir, "ext.zip")
        extract_dir = os.path.join(tmp_dir, "extracted")
        try:
            req_http = urllib.request.Request(url, headers={"User-Agent": "DonMatteo-Updater/5.3.1"})
            with urllib.request.urlopen(req_http, timeout=45) as resp, open(zip_path, "wb") as out_f:
                shutil.copyfileobj(resp, out_f)
            with zipfile.ZipFile(zip_path, "r") as zf:
                zf.extractall(extract_dir)
            src_root = extract_dir
            if not os.path.isfile(os.path.join(src_root, "manifest.json")):
                for root, _, files in os.walk(extract_dir):
                    if "manifest.json" in files:
                        src_root = root
                        break
            if not os.path.isfile(os.path.join(src_root, "manifest.json")):
                raise RuntimeError("Archive missing manifest.json")
            for dst in targets:
                shutil.copytree(src_root, dst, dirs_exist_ok=True)
            new_mac_host = os.path.join(src_root, "native-updater", "mac-host.sh")
            if os.path.isfile(new_mac_host):
                shutil.copy2(new_mac_host, os.path.join(HOST_DIR, "host.sh"))
                os.chmod(os.path.join(HOST_DIR, "host.sh"), 0o755)
            with open(os.path.join(targets[0], "manifest.json"), "r", encoding="utf-8") as mf:
                ver = json.load(mf).get("version", "updated")
            send_msg({"ok": True, "version": str(ver), "updatedDirs": len(targets)})
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)
    else:
        send_msg({"ok": False, "error": "Unknown action"})
except Exception as exc:
    send_msg({"ok": False, "error": str(exc)})
PY
