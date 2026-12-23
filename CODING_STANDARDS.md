# Coding Standards

Rules for writing and reviewing code in this repo. Tooling-enforced style (Biome, commitlint) lives in config, not here.

## Shared UI defaults

When a change alters a default in a shared UI primitive (`apps/openfit/src/components/ui/`) — sizing, layering, focus, or dismissal — name the consumers it affects and cover the highest-risk ones with app-level evidence (E2E or visual tests). Primitive unit tests can't catch how a default behaves inside real screens; call out any consumer left unverified.

## API route tests

API route tests run against migrated in-memory SQLite; don't mock Drizzle. Use `createTestDatabase()` from `src/test/test-db.ts` behind `vi.mock("@/db", ...)`, and mock only what is outside the database (for example the session lookup).

## Database transactions

Run multi-statement writes through `runTransaction` (`apps/openfit/db/transaction.ts`). Its callback is synchronous because the production Bun SQLite driver commits as soon as the callback returns, which for an `async` callback is its first `await`: later statements run outside the transaction, and a failure leaves the earlier ones saved. All requests share one connection, so a transaction held open across an `await` would also take in other requests' statements. `createTestDatabase()` emulates `async` callbacks, so a passing test doesn't show that one rolls back in production.

- Pass the callback's `tx` to helpers that take part in the transaction, and keep them synchronous too.
- Load response data after the transaction commits.
- Keep the names `db` and `tx`: the lint rules for direct transactions and unrun queries (`scripts/biome/no-unsafe-transaction.grit`) match on them.
- A query that isn't a statement of its own, such as the concise body of a `forEach` arrow, escapes lint and still never runs without `.run()`, `.all()`, `.get()` or `.sync()`.

After changing `runTransaction` or upgrading Drizzle or Bun, run `bun run test:transactions` in `apps/openfit/`. It checks rollback against the real Bun driver, which Vitest doesn't load.
