#!/bin/sh
set -e

# Apply database migrations on boot when enabled (recommended for Coolify:
# set RUN_MIGRATIONS=1 on the app service).
if [ "$RUN_MIGRATIONS" = "1" ]; then
  echo "[entrypoint] Running prisma migrate deploy..."
  (cd /migrate && ./node_modules/.bin/prisma migrate deploy --schema prisma/schema.prisma)
  echo "[entrypoint] Migrations applied."
fi

exec "$@"
