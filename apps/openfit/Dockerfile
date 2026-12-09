# syntax=docker/dockerfile:1.29

# OpenFit container image
#
# Runtime contract (docs/self-hosting.md):
# - Runs as the non-root `bun` user, UID/GID 1000:1000. Application files stay
#   root-owned and read-only to it.
# - One data volume at /data (OPENFIT_DATA_DIR) holding the SQLite database and
#   uploads. A fresh named volume inherits 1000:1000 0750 from the image; a bind
#   mount must be chowned to 1000:1000 first. Nothing is chowned at runtime.
# - Secrets are read only from files named by OPENFIT_*_FILE variables, such as
#   Compose secrets under /run/secrets.
# - scripts/start.js validates the configuration and data directory fail-closed,
#   migrates and seeds the database, then starts the Nitro server.
# - GET /health/live and /health/ready (alias /api/health) are the probes.

# Keep in step with packageManager in the root package.json.
ARG BUN_VERSION=1.4.5

# Stage 1: Build
FROM oven/bun:${BUN_VERSION}-alpine AS builder

WORKDIR /repo

# Install dependencies (cached layer - only re-runs when lockfile changes).
# Skip lifecycle scripts: the root "prepare" runs lefthook, which needs .git.
COPY package.json bun.lock turbo.json ./
COPY apps/openfit/package.json ./apps/openfit/package.json
COPY apps/docs/package.json ./apps/docs/package.json
COPY apps/mobile-app/package.json ./apps/mobile-app/package.json
RUN bun install --frozen-lockfile --ignore-scripts

# Copy source and build the openfit workspace
COPY . .
RUN bun run build:openfit
# Bundle the start script with the app modules it imports (config, migrations,
# seed, auth), so the runtime image needs no source; npm packages stay external.
RUN bun build apps/openfit/scripts/start.ts --target=bun --packages=external \
  --outfile=apps/openfit/.start/start.js

# Stage 2: Runtime
FROM oven/bun:${BUN_VERSION}-alpine AS runner

# tini forwards signals to the server and reaps zombies as PID 1.
RUN apk add --no-cache tini

WORKDIR /app

# Production dependencies of the bundled start script and seed.
COPY --from=builder /repo/apps/openfit/package.json ./package.json
RUN bun install --production --ignore-scripts

COPY --from=builder /repo/apps/openfit/.output ./.output
COPY --from=builder /repo/apps/openfit/db/migrations ./db/migrations
COPY --from=builder /repo/apps/openfit/.start/start.js ./scripts/start.js

# The single data mount point, owned by the runtime user so a fresh named volume
# inherits it without a root entrypoint or runtime chown.
RUN install -d -o 1000 -g 1000 -m 0750 /data

ENV NODE_ENV=production \
    PORT=3000 \
    OPENFIT_DATA_DIR=/data

VOLUME ["/data"]
EXPOSE 3000

USER 1000:1000

# The first start downloads exercise images while seeding, so allow it time.
HEALTHCHECK --interval=30s --timeout=5s --start-period=180s --retries=3 \
  CMD ["bun", "-e", "const port = process.env.NITRO_PORT ?? process.env.PORT ?? '3000'; const res = await fetch(`http://127.0.0.1:${port}/health/ready`); if (!res.ok) process.exit(1);"]

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["bun", "scripts/start.js"]
