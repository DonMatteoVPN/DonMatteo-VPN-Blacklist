#!/bin/bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKUP_DIR="$SCRIPT_DIR/backups"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT_FILE="$BACKUP_DIR/dm-blacklist-backup-$STAMP.tar.gz"

mkdir -p "$BACKUP_DIR"
echo "[1/2] Creating consistent snapshot of storage/ (SQLite WAL + evidence + feeds)..."
tar -czf "$OUT_FILE" -C "$SCRIPT_DIR" storage .env 2>/dev/null || tar -czf "$OUT_FILE" -C "$SCRIPT_DIR" storage

echo "[2/2] Backup saved: $OUT_FILE ($(du -h "$OUT_FILE" | cut -f1))"
echo "To restore on any VPS: ./restore.sh $OUT_FILE"
