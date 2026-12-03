# ============================================================================
# SPARTA SIAGA — Multi-stage Production Dockerfile
# Aligned with SPARTA Enterprise & Dokploy Production Standards (Actual + Dummy)
# ============================================================================

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN apt-get update -y && \
    apt-get install -y --no-install-recommends openssl ca-certificates && \
    rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@11.28.3 --activate
WORKDIR /app

# ----------------------------------------------------------------------------
# 1. Dependencies Stage
# ----------------------------------------------------------------------------
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml* .npmrc* ./
RUN pnpm install --frozen-lockfile

# ----------------------------------------------------------------------------
# 2. Builder Stage
# ----------------------------------------------------------------------------
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Defense-in-depth: Prune non-production, credentials, dummy SQL bundles, and local uploads before build
RUN rm -rf \
    app/api/simulation \
    tests \
    playwright.config.ts \
    test-api.mjs \
    sparta_p1_qa_report.md \
    public/simulasi-uat \
    public/uploads \
    database/dummy \
    storage \
    storage-dummy \
    docs \
    artifacts \
    scratch \
    backups \
    graphify-out \
    .graphify* && \
    find . -name "*.credentials.local" -delete

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
ENV TZ=UTC

# Environment & Subpath Build Arguments
# Actual root (/): default values below.
# Dummy (/pengujian): pass SPARTA_ENVIRONMENT=dummy, APP_ENV=dummy,
#   NEXT_PUBLIC_SPARTA_ENVIRONMENT=dummy, SPARTA_APP_BASE_PATH=/pengujian,
#   NEXT_PUBLIC_APP_BASE_PATH=/pengujian,
#   NEXT_PUBLIC_APP_URL=https://siaga.sparta-alfamart.web.id/pengujian
#   (without the URL arg the build keeps the actual root URL)
ARG SPARTA_ENVIRONMENT=production
ENV SPARTA_ENVIRONMENT=$SPARTA_ENVIRONMENT

ARG APP_ENV=production
ENV APP_ENV=$APP_ENV

ARG NEXT_PUBLIC_SPARTA_ENVIRONMENT=production
ENV NEXT_PUBLIC_SPARTA_ENVIRONMENT=$NEXT_PUBLIC_SPARTA_ENVIRONMENT

ARG NEXT_PUBLIC_APP_BASE_PATH=
ENV NEXT_PUBLIC_APP_BASE_PATH=$NEXT_PUBLIC_APP_BASE_PATH

ARG SPARTA_APP_BASE_PATH=
ENV SPARTA_APP_BASE_PATH=$SPARTA_APP_BASE_PATH

ARG NEXT_PUBLIC_APP_URL=https://siaga.sparta-alfamart.web.id
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV APP_BASE_URL=$NEXT_PUBLIC_APP_URL

ARG NEXT_PUBLIC_NOTIFICATIONS_ENABLED=true
ENV NEXT_PUBLIC_NOTIFICATIONS_ENABLED=$NEXT_PUBLIC_NOTIFICATIONS_ENABLED

ARG NEXT_PUBLIC_WEB_PUSH_ENABLED=true
ENV NEXT_PUBLIC_WEB_PUSH_ENABLED=$NEXT_PUBLIC_WEB_PUSH_ENABLED

ARG NEXT_PUBLIC_NOTIFICATION_GATE_REQUIRED=true
ENV NEXT_PUBLIC_NOTIFICATION_GATE_REQUIRED=$NEXT_PUBLIC_NOTIFICATION_GATE_REQUIRED

ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY=
ENV NEXT_PUBLIC_VAPID_PUBLIC_KEY=$NEXT_PUBLIC_VAPID_PUBLIC_KEY

ARG NEXT_PUBLIC_MAP_TILE_OSM_URL=
ENV NEXT_PUBLIC_MAP_TILE_OSM_URL=$NEXT_PUBLIC_MAP_TILE_OSM_URL

ARG NEXT_PUBLIC_MAP_TILE_ESRI_DARK_URL=
ENV NEXT_PUBLIC_MAP_TILE_ESRI_DARK_URL=$NEXT_PUBLIC_MAP_TILE_ESRI_DARK_URL

ARG NEXT_PUBLIC_MAP_TILE_ESRI_LIGHT_URL=
ENV NEXT_PUBLIC_MAP_TILE_ESRI_LIGHT_URL=$NEXT_PUBLIC_MAP_TILE_ESRI_LIGHT_URL

ARG NEXT_PUBLIC_BMS_SYSTEM_URL=
ENV NEXT_PUBLIC_BMS_SYSTEM_URL=$NEXT_PUBLIC_BMS_SYSTEM_URL

ARG NEXT_PUBLIC_BES_SYSTEM_URL=
ENV NEXT_PUBLIC_BES_SYSTEM_URL=$NEXT_PUBLIC_BES_SYSTEM_URL

# Run build with mode-isolated non-secret build placeholders
RUN node -e "import('./lib/runtime-env-consistency.mjs').then((m) => m.validateRuntimeEnvironmentConsistency(process.env));" && \
    if [ "$NEXT_PUBLIC_SPARTA_ENVIRONMENT" = "dummy" ] || [ "$SPARTA_ENVIRONMENT" = "dummy" ]; then \
      SPARTA_DUMMY_DATABASE_URL="postgresql://siaga_dummy_app:build_placeholder_pass@127.0.0.1:5432/siaga_dummy?sslmode=disable" \
      SPARTA_DUMMY_JWT_SECRET="build-time-dummy-jwt-secret-placeholder-min-32-chars" \
      SPARTA_DUMMY_PRIVATE_STORAGE_ROOT="/app/storage-dummy" \
      pnpm run build; \
    else \
      DATABASE_URL="postgresql://build_user:build_pass@localhost:5432/build_db" \
      JWT_SECRET="build-time-jwt-secret-placeholder-min-32-chars" \
      SESSION_SECRET="build-time-jwt-secret-placeholder-min-32-chars" \
      SPARTA_INTERNAL_WORKER_SECRET="build-time-worker-secret-placeholder-32-chars" \
      PRIVATE_STORAGE_ROOT="/app/storage" \
      pnpm run build; \
    fi

# ----------------------------------------------------------------------------
# 3. Production Runner Stage
# ----------------------------------------------------------------------------
FROM node:24-bookworm-slim AS runner
WORKDIR /app

ARG NEXT_PUBLIC_SPARTA_ENVIRONMENT=production
ARG NEXT_PUBLIC_APP_BASE_PATH=
ARG PRIVATE_STORAGE_ROOT=/app/storage
ARG SPARTA_DUMMY_PRIVATE_STORAGE_ROOT=

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV TZ=UTC
ENV PORT=3004
ENV HOSTNAME=0.0.0.0
ENV NEXT_PUBLIC_SPARTA_ENVIRONMENT=$NEXT_PUBLIC_SPARTA_ENVIRONMENT
ENV NEXT_PUBLIC_APP_BASE_PATH=$NEXT_PUBLIC_APP_BASE_PATH
ENV PRIVATE_STORAGE_ROOT=$PRIVATE_STORAGE_ROOT
ENV SPARTA_DUMMY_PRIVATE_STORAGE_ROOT=$SPARTA_DUMMY_PRIVATE_STORAGE_ROOT
# Enable explicitly on actual container only after checking worker readiness (NEVER on dummy)
ENV SPARTA_AUTONOMOUS_WORKER_ENABLED=false
ENV SPARTA_AUTONOMOUS_WEATHER_ALERTS=false

# Install ca-certificates and openssl in runner for external BMKG/USGS APIs and SSL
RUN apt-get update -y && \
    apt-get install -y --no-install-recommends openssl ca-certificates && \
    rm -rf /var/lib/apt/lists/*

# Create non-root system user
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 nextjs

# Copy static assets and standalone server
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=deps --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=builder /app/database ./database
COPY --from=builder /app/data ./data
COPY --from=builder /app/lib ./lib
COPY --from=builder /app/types ./types
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/scripts/migrate-production.mjs ./scripts/migrate-production.mjs
COPY --from=builder /app/scripts/worker-daemon.ts ./scripts/worker-daemon.ts
COPY --from=builder /app/scripts/supervise-web-worker.mjs ./scripts/supervise-web-worker.mjs
COPY --from=builder /app/scripts/health-combined.mjs ./scripts/health-combined.mjs
COPY --from=builder /app/scripts/migrate-storage-to-drive.ts ./scripts/migrate-storage-to-drive.ts
COPY --from=builder /app/scripts/index-store-photos.ts ./scripts/index-store-photos.ts
COPY --from=builder /app/package.json ./package.json

# Guarantee zero dummy bundles, credentials, or actual uploads leak into final image,
# and prepare isolated private storage mount points
RUN rm -rf /app/public/uploads /app/public/simulasi-uat /app/database/dummy /app/scratch && \
    find /app -name "*.credentials.local" -delete && \
    mkdir -p /app/storage /app/storage-dummy && \
    chown -R nextjs:nodejs /app/storage /app/storage-dummy

USER nextjs

EXPOSE 3004

HEALTHCHECK --interval=30s --timeout=5s --start-period=90s --retries=3 \
  CMD ["node", "scripts/health-combined.mjs"]

CMD ["node", "scripts/supervise-web-worker.mjs"]
