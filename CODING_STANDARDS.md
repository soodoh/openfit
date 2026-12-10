# Coding Standards

Rules for writing and reviewing code in this repo. Tooling-enforced style (Biome, commitlint) lives in config, not here.

## Shared UI defaults

When a change alters a default in a shared UI primitive (`apps/openfit/src/components/ui/`) — sizing, layering, focus, or dismissal — name the consumers it affects and cover the highest-risk ones with app-level evidence (E2E or visual tests). Primitive unit tests can't catch how a default behaves inside real screens; call out any consumer left unverified.

## API route tests

API route tests run against migrated in-memory SQLite; don't mock Drizzle. Use `createTestDatabase()` from `src/test/test-db.ts` behind `vi.mock("@/db", ...)`, and mock only what is outside the database (for example the session lookup).
