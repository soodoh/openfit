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

# Copy auth helpers imported by db/seed.ts via @/lib/auth
COPY --from=builder /repo/apps/openfit/src/lib/auth.ts ./src/lib/auth.ts
COPY --from=builder /repo/apps/openfit/src/lib/auth-config.ts ./src/lib/auth-config.ts
COPY --from=builder /repo/apps/openfit/src/lib/auth-policy.ts ./src/lib/auth-policy.ts
COPY --from=builder /repo/apps/openfit/src/lib/client-ip.ts ./src/lib/client-ip.ts

# Copy public assets
COPY --from=builder /repo/apps/openfit/public ./public

# Copy entrypoint
COPY --from=builder /repo/apps/openfit/scripts ./scripts
RUN chmod +x ./scripts/docker-entrypoint.sh

# Create data directory for SQLite and uploads
RUN mkdir -p /app/data/uploads

ENV NODE_ENV=production
ENV DATABASE_URL=file:/app/data/openfit.db

EXPOSE 3000

ENTRYPOINT ["/sbin/tini", "--", "/app/scripts/docker-entrypoint.sh"]
