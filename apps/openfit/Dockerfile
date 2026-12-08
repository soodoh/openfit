# Stage 1: Build
FROM oven/bun:1-alpine AS builder

WORKDIR /repo

# Install build dependencies
RUN apk add --no-cache bash

# Install dependencies (cached layer - only re-runs when lockfile changes).
# Skip lifecycle scripts: the root "prepare" runs lefthook (needs .git, useless
# in images) and openfit's "postinstall" patches node_modules for Vitest browser
# mode (not used in production builds).
COPY package.json bun.lock turbo.json ./
COPY apps/openfit/package.json ./apps/openfit/package.json
COPY apps/docs/package.json ./apps/docs/package.json
COPY apps/mobile-app/package.json ./apps/mobile-app/package.json
RUN bun install --frozen-lockfile --ignore-scripts

# Copy source and build the openfit workspace
COPY . .
RUN bun run build:openfit
# Bundle the seed script with the app modules it imports (such as @/lib/auth), so
# the runtime image never has to list them; npm packages stay external.
RUN bun build apps/openfit/db/seed.ts --target=bun --packages=external \
  --outfile=apps/openfit/.seed/seed.js

# Stage 2: Runtime
FROM oven/bun:1-alpine AS runner

WORKDIR /app

# Install tini for PID 1 signal forwarding and zombie reaping
RUN apk add --no-cache tini

# Copy Nitro server output
COPY --from=builder /repo/apps/openfit/.output ./.output

# Copy package files and install production deps directly (avoids symlink issues from monorepo)
COPY --from=builder /repo/apps/openfit/package.json ./package.json
RUN bun install --production --ignore-scripts
COPY --from=builder /repo/apps/openfit/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /repo/apps/openfit/tsconfig.json ./tsconfig.json

# Copy db source (scripts, schema, migrations, seed data)
COPY --from=builder /repo/apps/openfit/db ./db

# Copy the bundled seed script; scripts/init.sh runs it via SEED_SCRIPT
COPY --from=builder /repo/apps/openfit/.seed/seed.js ./db/seed.js

# Copy public assets
COPY --from=builder /repo/apps/openfit/public ./public

# Copy entrypoint
COPY --from=builder /repo/apps/openfit/scripts ./scripts
RUN chmod +x ./scripts/docker-entrypoint.sh

# Create data directory for SQLite and uploads
RUN mkdir -p /app/data/uploads

ENV NODE_ENV=production
ENV DATABASE_URL=file:/app/data/openfit.db
ENV SEED_SCRIPT=db/seed.js

EXPOSE 3000

ENTRYPOINT ["/sbin/tini", "--", "/app/scripts/docker-entrypoint.sh"]
