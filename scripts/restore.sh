#!/usr/bin/env bash
# Restore a backup produced by scripts/backup.sh into the target database.
# DESTRUCTIVE: --clean drops existing objects first.
# Usage:
#   DATABASE_URL=postgresql://... ./scripts/restore.sh backups/tender_YYYYmmdd_HHMMSS.dump
set -euo pipefail

DUMP_FILE="${1:?Usage: restore.sh <dump-file>}"
if [ -z "${DATABASE_URL:-}" ] && [ -f .env ]; then
  DATABASE_URL=$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d '=' -f2- | tr -d '"')
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "ERROR: DATABASE_URL is not set" >&2
  exit 1
fi
if [ ! -f "$DUMP_FILE" ]; then
  echo "ERROR: dump file not found: $DUMP_FILE" >&2
  exit 1
fi

echo "Restoring $DUMP_FILE into $DATABASE_URL"
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$DATABASE_URL" "$DUMP_FILE"
echo "Restore completed."
