#!/bin/sh
set -e
# Local development: migrate and seed the database. Run it with `bun run db:init`,
# which supplies the generated development secret. The container's
# scripts/start.ts does the same on every start.

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_ROOT"

echo "OpenFit Database Initialization"
echo "================================"

echo "Running database migrations..."
bun run db/migrate.ts

echo "Seeding database..."
bun run db/seed.ts

echo ""
echo "Initialization complete!"
