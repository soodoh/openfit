# Coding Standards

Rules for writing and reviewing code in this repo. Tooling-enforced style (Biome, commitlint) lives in config, not here.

## Shared UI defaults

When a change alters a default in a shared UI primitive (`apps/openfit/src/components/ui/`) — sizing, layering, focus, or dismissal — name the consumers it affects and cover the highest-risk ones with app-level evidence (E2E or visual tests). Primitive unit tests can't catch how a default behaves inside real screens; call out any consumer left unverified.

## API route tests

API route tests run against migrated in-memory SQLite. Replace `@/db` with the shared module `src/test/db-mock.ts` (`vi.mock("@/db", () => import("@/test/db-mock"))`, then seed and read through its `database`), and mock only what is outside the database (for example the session lookup).

## Query state tests

Tests of a view's loading, failed or refetching states run the real query hooks over `stubFetch` (`apps/openfit/src/test/fetch.ts`), because a mocked result can describe a state that React Query never produces.

When a test does mock a query hook, name the mock after the hook (`useGym` or `mockUseGym`, not `gym`): `scripts/biome/no-untyped-query-mock.grit` only knows a hook's mock by its name. A typed mock makes typecheck reject a partial result; still build the result with `queryResult` or `infiniteQueryResult` (`apps/openfit/src/test/query-result.ts`), because a complete hand-written one can be in an impossible state. Neither check sees a result returned straight from a `vi.mock` factory (`useUnits: () => …`), so use the builders there too.

## Database transactions

Run multi-statement writes through `runTransaction` (`apps/openfit/db/transaction.ts`). Its callback is synchronous because the production Bun SQLite driver commits as soon as the callback returns, which for an `async` callback is its first `await`: later statements run outside the transaction, and a failure leaves the earlier ones saved. All requests share one connection, so a transaction held open across an `await` would also take in other requests' statements.

- Pass the callback's `tx` to helpers that take part in the transaction, and keep them synchronous too.
- Load response data after the transaction commits.
- Keep the names `db` and `tx`: the lint rules for direct transactions and unrun queries (`scripts/biome/no-unsafe-transaction.grit`) match on them.
- A query that isn't a statement of its own, such as the concise body of a `forEach` arrow, escapes lint and still never runs without `.run()`, `.all()`, `.get()` or `.sync()`.

CI's `Unit Tests` job runs `bun run test:transactions`, which checks rollback against the real Bun driver that Vitest doesn't load.

## Failed queries

A query that failed must not look like one that found nothing. `scripts/biome/no-silent-query.grit` reports a hook's `data` destructured without `isError`, `error` or `status`. Taking one of those only satisfies the rule: it has to change what the screen shows. Suppress the rule only when a failure shows nothing untrue and hides nothing the user needs, and say in the comment what the user sees.

The rule can't see a query kept whole. After `const gym = useGym(id)`, don't read `gym.data` without also reading `gym.isError` or passing the query to `useQueryRetry` or `useQueriesRetry`, including in a component the query is passed to.

To show a failed load with a Retry, pass the query to `useQueryRetry`, or several to `useQueriesRetry` (`apps/openfit/src/hooks/use-inline-retry.ts`), rather than working the failure out from the query's flags. `useQueryRetry` says in `shown` whether to show the error, which holds while the load is repeated; with `useQueriesRetry`, show it while `failed || retrying`. Content that has loaded outlives a failed refetch unless the view sets `useQueryRetry`'s `reportFailedRefetch`, so set that where a failed refetch must show. [React Query states](apps/openfit/docs/query-states.md) lists the cases where the flags mislead.
