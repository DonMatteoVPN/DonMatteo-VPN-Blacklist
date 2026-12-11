#!/bin/bash
set -euo pipefail
if [ $# -lt 1 ]; then
  echo "Usage: ./restore.sh <path-to-backup.tar.gz>"
  exit 1
fi
BACKUP_FILE="$1"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "[ERROR] Backup file not found: $BACKUP_FILE"
  exit 1
fi

echo "[1/3] Stopping running containers..."
cd "$SCRIPT_DIR"
docker compose down || true

echo "[2/3] Extracting backup into $SCRIPT_DIR..."
tar -xzf "$BACKUP_FILE" -C "$SCRIPT_DIR"

echo "[3/3] Starting containers..."
docker compose up -d --build
echo "[OK] Restore complete!"
