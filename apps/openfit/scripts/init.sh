#!/bin/sh
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

cd "$PROJECT_ROOT"

echo "OpenFit Database Initialization"
echo "================================"

# Ensure data directory exists
mkdir -p data/uploads

# Run migrations
echo "Running database migrations..."
bun run db/migrate.ts

# Seed database
echo "Seeding database..."
# The Docker image sets SEED_SCRIPT to its bundled seed; local dev runs the source.
bun run "${SEED_SCRIPT:-db/seed.ts}"

echo ""
echo "Initialization complete!"
