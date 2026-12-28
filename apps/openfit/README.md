# Open Fit

A fitness tracking application built with TanStack Start, SQLite, and Drizzle ORM.

## Development Setup

For contributors who want to run the full development environment.

### Prerequisites

- [Node.js](https://nodejs.org/) 26+
- [Bun](https://bun.sh/) package manager

### 1. Clone and Install

```bash
git clone https://github.com/soodoh/openfit.git
cd openfit
bun install
```

### 2. Configure Environment

Copy `apps/openfit/.env.example` to `apps/openfit/.env.local` and configure as needed. The app uses SQLite by default, so no external database is required. Secrets are read from files: the dev, `db:init` and `db:seed` scripts generate a Better Auth secret in `apps/openfit/.secrets/` (gitignored) on first use.

### 3. Initialize Database

```bash
bun run db:migrate    # Run database migrations
bun run db:seed       # Seed exercise data (873 exercises)
```

Set `OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS=true` when running `db:seed` to skip
external exercise image downloads for faster local setup or CI test containers.

### 4. Start Development Server

```bash
bun run dev:openfit
```

Open [http://localhost:3000](http://localhost:3000) to get started. The first user to register becomes the admin.

### Seed Test Data (Optional)

```bash
bun run db:seed-mock -- your@email.com
```

---

## Self-Hosted Auth Configuration

To run OpenFit with Docker, follow the [self-hosting guide](../../docs/self-hosting.md).
Auth is configured with environment variables, and each secret with a file named
by an `OPENFIT_*_FILE` variable. The container validates them at startup and
refuses to start on an invalid or half-configured setting.

Email/password sign-in is enabled by default. Set
`OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION=true` to block new email/password
signups while keeping existing email/password sign-in working.

Set `OPENFIT_DISABLE_REGISTRATION=true` to block self-service account creation
after the first user is created. OIDC providers can still auto-provision users
when their indexed provider config sets `OPENFIT_OIDC_N_ALLOW_ACCOUNT_CREATION=true`.

The first account created on a fresh install becomes an admin whether it is
created through email/password, social login, or OIDC. Registration policy is
checked again when a user is created, including at an identity-provider callback.
Creation from an unrecognized origin is rejected; supported direct email signup
calls, including the seed script, retain the same policy checks.

Provider status uses the same startup configuration and current bootstrap state
as registration checks. If status cannot be loaded, the login page offers a retry
and keeps registration unavailable while existing email/password sign-in remains
available.

OIDC providers are configured with indexed variables:

```env
OPENFIT_OIDC_1_PROVIDER_ID=authentik
OPENFIT_OIDC_1_PROVIDER_NAME=Authentik
OPENFIT_OIDC_1_CLIENT_ID=replace-with-client-id
OPENFIT_OIDC_1_CLIENT_SECRET_FILE=/run/secrets/oidc_1_client_secret
OPENFIT_OIDC_1_ISSUER=https://auth.example.com/application/o/openfit
OPENFIT_OIDC_1_ALLOW_ACCOUNT_CREATION=true
```

Use this callback URL in the OIDC provider:

```text
https://your-openfit-host.example.com/api/auth/callback/<provider-id>
```

### Client IPs for sign-in rate limiting

Sign-in, sign-up, and other auth requests are rate limited per client IP. Pick
the setup that matches how requests reach OpenFit:

- **Direct exposure** (clients connect straight to the container): no
  configuration needed. OpenFit uses the connection address and ignores
  `X-Forwarded-For`, so a client can't dodge the limit by changing it.
- **Reverse proxy** (nginx, Caddy, Traefik): set `OPENFIT_TRUSTED_PROXIES` to the
  proxy's address or subnet as OpenFit sees it, for example its Docker network
  address. OpenFit then reads the client from `X-Forwarded-For`, skipping
  trusted hops from the right. Without it, every client shares the proxy's
  limit, and OpenFit logs a hint once. Caddy's `reverse_proxy` sends
  `X-Forwarded-For` by default; for nginx:

  ```nginx
  location / {
    proxy_pass http://openfit:3000;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }
  ```

  ```env
  OPENFIT_TRUSTED_PROXIES=172.18.0.2
  ```

- **Cloudflare**: set `OPENFIT_TRUSTED_PROXIES` to whatever connects to OpenFit
  (Cloudflare's [published ranges](https://www.cloudflare.com/ips/), or your
  `cloudflared` or proxy container) and read Cloudflare's client header:

  ```env
  OPENFIT_TRUSTED_PROXIES=172.18.0.3
  OPENFIT_CLIENT_IP_HEADER=cf-connecting-ip
  ```

List only your proxies, never a broad private range such as `10.0.0.0/8` that
also contains clients: anything in `OPENFIT_TRUSTED_PROXIES` can choose the client IP.
OpenFit refuses to start if an entry isn't a valid IP or CIDR range.

---

## Project Structure

```
apps/openfit/
├── src/
│   ├── routes/            # UI and API routes
│   ├── components/        # Feature components
│   ├── hooks/             # Query/mutation hooks
│   └── lib/               # Shared utilities and auth helpers
├── db/                    # Drizzle schema/migrations/seeds
├── e2e/                   # Playwright tests
├── public/                # Static assets
└── scripts/               # Setup/entrypoint scripts
```

## Tech Stack

- **Frontend**: TanStack Start, React 19, TypeScript
- **Database**: SQLite with Drizzle ORM
- **Data Fetching**: TanStack React Query
- **Authentication**: BetterAuth (email/password + optional Google, GitHub, Discord OAuth)
- **Styling**: Tailwind CSS, shadcn/ui components
- **Drag & Drop**: dnd-kit

---

## Contributing

### Production E2E tests

Use the [production Docker E2E runner](docs/production-e2e.md) to reproduce CI locally with a fresh database.

### Visual regression tests

See [the visual testing guide](docs/visual-testing.md) for the pinned compare-only workflow and how to update reviewed references.

See [Exercise catalog files](docs/exercise-catalog.md) for the format of the built-in exercises, its checks and the build script.

### Creating a Changeset

This project uses [Changesets](https://github.com/changesets/changesets) for version management. When making changes that should be included in a release, create a changeset:

```bash
bun run changeset
```

You'll be prompted to:

1. Select the type of change: `patch` (bug fix), `minor` (new feature), or `major` (breaking change)
2. Write a summary of your changes

This creates a markdown file in `.changeset/` that should be committed with your PR.

### Release Workflow

Releases are automated via GitHub Actions:

1. **Create changes** - Make your code changes and create a changeset
2. **Open a PR** - Include the changeset file with your changes. CI runs lint,
   typecheck, unit tests, the container contract smoke test, and a reduced
   Playwright suite against the Docker image.
3. **Merge to main** - After CI passes on main, the Release workflow versions any
   pending changesets and commits `chore: release` (the version bump in
   `apps/openfit/package.json` and `apps/openfit/CHANGELOG.md`) straight to main,
   then creates the GitHub Release and `vX.Y.Z` git tag.
4. **Images** - Every Release run builds `linux/amd64` and `linux/arm64` images
   with provenance and an SBOM and pushes them to `ghcr.io/soodoh/openfit`.

### Docker Image Tags

- `edge`, `main` - Latest main branch build
- `sha-<7>` - A specific commit
- `x.y.z`, `x.y`, `x`, `latest` - The latest stable release, moved only when the
  version changes (a prerelease is tagged `x.y.z-pre` only)
