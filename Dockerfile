# =============================================================
# Tender Management System — production image (Next.js standalone)
# Build:  docker build -t tender-management .
# Run:    docker run -p 3000:3000 --env-file .env tender-management
# Migrations run automatically on boot when RUN_MIGRATIONS=1.
# =============================================================

FROM node:22-alpine AS base
RUN corepack enable pnpm

# ---- Dependencies (full, for building) ----
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts

# ---- Build ----
FROM base AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm prisma generate
ENV NEXT_TELEMETRY_DISABLED=1
# Build-time env placeholders (real values are injected at runtime)
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"
ENV AUTH_SECRET="build-time-placeholder-secret-not-used"
RUN pnpm build

# ---- Production-only deps for the migration runner (prisma CLI) ----
FROM base AS migrate-deps
WORKDIR /migrate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile --ignore-scripts
COPY prisma ./prisma

# ---- Runtime ----
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# Next.js standalone server
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=build --chown=nextjs:nodejs /app/public ./public

# Prisma CLI + schema/migrations for `migrate deploy` on boot
COPY --from=migrate-deps --chown=nextjs:nodejs /migrate /migrate

COPY --chown=nextjs:nodejs docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

USER nextjs
EXPOSE 3000

# Orchestrator-visible health: /api/health answers 200 only when the app is
# up AND can reach the database. start-period covers boot + migrate deploy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch(\`http://127.0.0.1:\${process.env.PORT || 3000}/api/health\`).then((res) => process.exit(res.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["node", "server.js"]
