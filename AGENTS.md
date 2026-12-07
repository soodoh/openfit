# Repository Guidelines

## Project Structure & Module Organization

This repository is a Turborepo monorepo with app workspaces under `apps/`:

- `apps/openfit/`: TanStack Start + React TypeScript app
- `apps/docs/`: docs workspace (currently a skeleton)
- `apps/mobile-app/`: mobile workspace (currently a skeleton)

OpenFit core code lives in `apps/openfit/src/`:

- `apps/openfit/src/routes/`: page and API routes (`api/*` for server endpoints, `*.tsx` for UI routes)
- `apps/openfit/src/components/`: feature UI (`auth`, `sessions`, `routines`, `ui`, etc.)
- `apps/openfit/src/hooks/`: React Query hooks split into `queries/` and `mutations/`
- `apps/openfit/src/lib/`: shared utilities, auth helpers, and types

Data and infra:

- `apps/openfit/db/schema/`, `apps/openfit/db/migrations/`, `apps/openfit/db/seed.ts` for Drizzle + SQLite
- `apps/openfit/e2e/` for Playwright tests (fixtures, page objects, specs)
- `apps/openfit/public/` static assets, `apps/openfit/scripts/` setup/entrypoint scripts

## Build, Test, and Development Commands

Use Bun for package management and scripts:

- `bun run dev` or `bun run dev:openfit`: start OpenFit dev server
- `bun run build`: build all workspaces
- `bun run build:openfit`: build OpenFit
- `bun run lint`: lint all workspaces
- `bun run test:run`: single-run tests across workspaces
- `bun run test:coverage`: OpenFit coverage report
- `bun run test:e2e`: OpenFit Playwright E2E suite
- `bun run db:migrate` / `bun run db:seed`: run OpenFit database tasks

## Coding Style & Naming Conventions

- TypeScript with strict settings; use 2-space indentation and semicolons.
- Prefer alias imports (`@/...`, `@/db/...`); relative imports outside same folder fail lint.
- Under `src/components/`, Biome enforces PascalCase stems for `.tsx` files, including `ComponentName.test.tsx`. Use `use-*.ts` for hooks (`use-*.tsx` outside `src/components/`). Route filenames follow TanStack conventions (for example `gyms.$id.ts`).
- Run `bun run lint` before opening a PR.
- Follow `CODING_STANDARDS.md` for rules tooling can't enforce; code review checks against it.

## Testing Guidelines

- Unit/component tests use Vitest + Testing Library.
- Keep test files as `*.test.ts` or `*.test.tsx` near related code (see `apps/openfit/src/lib` and `apps/openfit/src/components/ui`).
- E2E tests use Playwright under `apps/openfit/e2e/tests/**` with `*.spec.ts` naming.
- Visual tests use dedicated suites: Vitest `apps/openfit/visual/components/*.visual.tsx` and Playwright `apps/openfit/e2e/visual/*.spec.ts`. See the [visual testing guide](apps/openfit/docs/visual-testing.md) for compare and update commands.
- For the full suite, run `bun run test:coverage`: it is CI's unit-test gate and enforces the coverage thresholds `test:run` skips. Add relevant `bun run test:e2e` flows for user-facing changes.
- When a component or route test fails in browser mode, check [Vitest browser mode](apps/openfit/docs/vitest-browser-mode.md) for locator API differences and known pitfalls.

## Commit & Pull Request Guidelines

- Follow Conventional Commits (`feat:`, `fix:`, `chore:`, `ci:`, `refactor:`), matching existing history.
- Keep commits focused and descriptive; include schema or seed updates when behavior depends on them.
- PRs should include: clear summary, linked issue (if any), testing notes, and UI screenshots for visual changes.
- `main` requires the `CI gate` and `PR title` checks. Squash merges use the PR title as the commit subject, so it must pass commitlint. `CI gate` runs `scripts/ci-gate.sh`; test changes to it with `bun run test:workflow`.
- For release-worthy changes, add a changeset via `bun run changeset`.

## Security & Configuration Tips

- Copy `apps/openfit/.env.example` to `apps/openfit/.env.local`; never commit secrets.
- Validate auth/storage-related environment variables before running E2E or Docker workflows.

## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues (`soodoh/openfit`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role triage vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
