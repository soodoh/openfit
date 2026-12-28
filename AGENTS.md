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
- `bun run lint`: lint all workspaces (warnings fail)
- `bun run typecheck`: typecheck all workspaces
- `bun run test:run`: single-run tests across workspaces
- `bun run test:coverage`: OpenFit coverage report
- `apps/openfit/scripts/e2e-pr.sh`: E2E against the production Docker image, as CI runs it; needs no `.env.local`. Add `-- --project=mobile-safari` for iPhone WebKit. See [production E2E](apps/openfit/docs/production-e2e.md).
- `bun run db:migrate` / `bun run db:seed`: run OpenFit database tasks
- `bun run test:smoke`: container contract smoke test of `deploy/compose.yaml` (needs Docker; set `OPENFIT_SMOKE_IMAGE` to reuse a built image)
- Before changing Turborepo config or commands, read the docs bundled with the installed `turbo` package (`node -p "require.resolve('turbo/package.json')"`, then its `docs/`); they can differ from your training data.

## Coding Style & Naming Conventions

- TypeScript with strict settings; use 2-space indentation and semicolons.
- Prefer alias imports (`@/...`, `@/db/...`); imports of `..` or `../...` fail lint, except in `apps/openfit/scripts/`, which has no alias.
- Under `src/components/`, Biome enforces PascalCase stems for `.tsx` files, including `ComponentName.test.tsx`. Use `use-*.ts` for hooks (`use-*.tsx` outside `src/components/`). Route filenames follow TanStack conventions (for example `gyms.$id.ts`).
- Run `bun run lint` before opening a PR.
- Follow `CODING_STANDARDS.md` for rules tooling can't enforce; code review checks against it.
- Before writing or changing code that reads a query's loading, error, fetching or paging state, read [React Query states](apps/openfit/docs/query-states.md).

## Testing Guidelines

- Unit/component tests use Vitest + Testing Library.
- Keep test files as `*.test.ts` or `*.test.tsx` near related code (see `apps/openfit/src/lib` and `apps/openfit/src/components/ui`).
- E2E tests use Playwright under `apps/openfit/e2e/tests/**` with `*.spec.ts` naming.
- Visual tests use dedicated suites: Vitest `apps/openfit/visual/components/*.visual.tsx` and Playwright `apps/openfit/e2e/visual/*.spec.ts`. See the [visual testing guide](apps/openfit/docs/visual-testing.md) for compare and update commands.
- Updating visual references: CI compare jobs refuse `--update` (never set `VISUAL_UPDATE_OVERRIDE` yourself), and `--update` requires a native `linux/amd64` Docker daemon (such as the home-lab T3 Code runner). When a change intentionally updates UI covered by visual tests, run `apps/openfit/scripts/visual-test.sh <suite> --update <test-file> [<test-file>...]` (without `CI=true`), visually inspect the updated PNGs, rerun compare mode to confirm green, and commit only the affected verified PNGs with the PR. On non-`amd64` hosts (for example an ARM Mac), ask the owner to dispatch `Visual update` instead, naming the PR, suite, test file and expected visual change.
- For the full suite, run `bun run test:coverage`: it is CI's unit-test gate and enforces the coverage thresholds `test:run` skips. Add relevant E2E flows for user-facing changes; tag phone-sheet and touch tests `@webkit` so the PR lane also runs them in iPhone WebKit.
- When a component or route test fails in browser mode, check [Vitest browser mode](apps/openfit/docs/vitest-browser-mode.md) for locator API differences and known pitfalls.

## Commit & Pull Request Guidelines

- Follow Conventional Commits (`feat:`, `fix:`, `chore:`, `ci:`, `refactor:`), matching existing history.
- Keep commits focused and descriptive; include schema or seed updates when behavior depends on them.
- PRs should include: clear summary, linked issue (if any), and testing notes. For visual changes, name the committed visual references that show the result, or say which changed state no reference covers. Add screenshots only if you can attach images.
- `main` requires the `CI gate` and `PR title` checks. Squash merges use the PR title as the commit subject, so it must pass commitlint. `CI gate` runs `scripts/ci-gate.sh`; test changes to it, or to `apps/openfit/scripts/visual-test.sh`, with `bun run test:workflow`.
- Non-`deps` `feat`/`fix` PRs touching shipped `apps/openfit` files (`src/` excluding `*.test.{ts,tsx}`, `db/` excluding `*.test.ts`, `public/`, `Dockerfile`, `package.json`, `scripts/start.ts`) must add a `.changeset/*.md` targeting `"openfit"` (even when `.changeset/` is absent from a ticket's planned files); check locally with `bash scripts/ci-gate.sh changeset origin/main HEAD "<pr-title>"`.

## Security & Configuration Tips

- Copy `apps/openfit/.env.example` to `apps/openfit/.env.local`; never commit secrets.
- Only `apps/openfit/src/lib/config.ts` reads `process.env` (Biome `noProcessEnv`); add settings there as `OPENFIT_*` and secrets as `OPENFIT_*_FILE`, and update [self-hosting](docs/self-hosting.md).
- Harnesses never pass raw secrets: they write random read-only files and pass `*_FILE` variables.
- Validate auth/storage-related environment variables before running E2E or Docker workflows.

## Agent skills

### Issue tracker

Issues and specs are tracked in GitHub Issues (`soodoh/openfit`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role triage vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Automation

Automated coding workflows (`triage`, `to-tickets`, `implement`, `pr-lifecycle`, `sweep`, `retro`, `arch-review`) run on the self-hosted T3 Code server from [`soodoh/dotfiles`](https://github.com/soodoh/dotfiles) (`dotfiles/personal/t3/workflows/`). Unlabeled or `needs-triage` issues are triaged automatically, `ready-for-agent` issues are implemented in isolated worktrees, and PRs are reviewed and squash-merged after GitHub Actions CI (`ci.yml`) passes (with Protected Paths such as `.github/` requiring explicit approval in T3's Needs You queue).
