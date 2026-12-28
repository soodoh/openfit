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
ARG BUN_VERSION=1.5.0

# The manifests and lockfile that both installs resolve from (cached layers -
# dependencies only reinstall when these change).
FROM oven/bun:${BUN_VERSION}-alpine AS manifests

WORKDIR /repo

COPY package.json bun.lock ./
COPY apps/openfit/package.json ./apps/openfit/package.json
COPY apps/docs/package.json ./apps/docs/package.json
COPY apps/mobile-app/package.json ./apps/mobile-app/package.json

# Stage 1: Runtime dependencies of the bundled start script, seed and server.
# - Hoisted: the flat node_modules that /app/scripts and /app/.output resolve from.
#   It holds everything only while nothing nests under apps/openfit, so fail then.
# - No peers: a devDependency that satisfies an optional peer (vitest,
#   drizzle-kit) would be installed too. Peers needed at runtime must be
#   dependencies of the app or of another package.
FROM manifests AS deps

RUN bun install --frozen-lockfile --production --ignore-scripts \
      --filter openfit --linker hoisted --omit=peer \
  && rm -f node_modules/openfit \
  && if [ -e apps/openfit/node_modules ]; then \
       echo 'Packages nested under apps/openfit/node_modules would be left out of the image.' >&2; \
       exit 1; \
     fi

# Stage 2: Build
FROM manifests AS builder

# Skip lifecycle scripts: the root "prepare" runs lefthook, which needs .git.
COPY turbo.json ./
RUN bun install --frozen-lockfile --ignore-scripts

# Copy source and build the openfit workspace
COPY . .
# The image takes the illustrations from their own stage instead.
RUN bun run build:openfit && rm -r apps/openfit/.output/public/catalog-images
# Bundle the start script with the app modules it imports (config, migrations,
# seed, auth), so the runtime image needs no source; npm packages stay external.
RUN bun build apps/openfit/scripts/start.ts --target=bun --packages=external \
  --outfile=apps/openfit/.start/start.js

# Stage 3: The catalog's illustrations, for a layer of their own, so that updating
# the app doesn't download them again. That takes the same layer from every build,
# also without a build cache, so the files and folders all get one fixed date.
FROM oven/bun:${BUN_VERSION}-alpine AS illustrations

COPY apps/openfit/public/catalog-images /layer/app/.output/public/catalog-images
RUN find /layer -exec touch -d @0 {} +

# Stage 4: Runtime
FROM oven/bun:${BUN_VERSION}-alpine AS runner

# tini forwards signals to the server and reaps zombies as PID 1.
RUN apk add --no-cache tini

WORKDIR /app

# --link keeps the layer the same when the layers below it change.
COPY --link --from=illustrations /layer/ /
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=builder /repo/apps/openfit/package.json ./package.json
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
