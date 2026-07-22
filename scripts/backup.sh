#!/usr/bin/env bash
# Database backup (custom format, compressed). Reads DATABASE_URL from the
# environment or .env. Usage:
#   ./scripts/backup.sh [output-dir]        # default ./backups
set -euo pipefail

OUT_DIR="${1:-backups}"
if [ -z "${DATABASE_URL:-}" ] && [ -f .env ]; then
  DATABASE_URL=$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d '=' -f2- | tr -d '"')
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is not set" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
STAMP=$(date +%Y%m%d_%H%M%S)
FILE="$OUT_DIR/tender_${STAMP}.dump"

pg_dump --format=custom --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$FILE"
echo "Backup written: $FILE ($(du -h "$FILE" | cut -f1))"

# Retention: keep the 14 most recent dumps
ls -1t "$OUT_DIR"/tender_*.dump 2>/dev/null | tail -n +15 | xargs -r rm --
