# OpenFit Monorepo

This repository is a Turborepo with the following workspaces:

- `apps/openfit`: Main OpenFit web application.
- `apps/docs`: Documentation app (skeleton).
- `apps/mobile-app`: Mobile app (skeleton).

## Self-hosting

```bash
mkdir openfit && cd openfit
curl -fsSLO https://raw.githubusercontent.com/soodoh/openfit/main/deploy/compose.yaml
echo 'OPENFIT_ORIGIN=https://fit.example.com' > .env
mkdir -p secrets && openssl rand -base64 48 | tr -d '\n' > secrets/better_auth_secret
sudo chown 1000:1000 secrets/* && sudo chmod 0400 secrets/*
docker compose up -d
```

See the [self-hosting guide](docs/self-hosting.md) for secrets, the data volume,
health probes, and upgrading from images before 0.10.0.

## Prerequisites

- Node.js 26+
- Bun

## Install

```bash
bun install
```

## Common Commands

```bash
bun run dev             # Run openfit in dev mode
bun run build           # Build all workspaces
bun run lint            # Lint all workspaces
bun run typecheck       # Typecheck all workspaces
bun run test:run        # Run test suites for all workspaces
bun run test:e2e        # Run openfit e2e tests
```

## Workspace Commands

```bash
bun run dev:openfit
bun run dev:docs
bun run dev:mobile-app
```
