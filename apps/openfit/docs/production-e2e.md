# Run production E2E locally

Use the [Docker E2E runner](../scripts/e2e-pr.sh) to reproduce the CI job against the production app, not the Vite dev server. Run from the repository root with Docker, Bun, curl, OpenSSL, installed workspace dependencies, and Playwright Chromium and WebKit (`cd apps/openfit && bunx playwright install chromium webkit`). By default it runs the Chromium projects plus the tests tagged `@webkit` (phone sheets and touch) in iPhone WebKit, as CI does.

```sh
# One spec, with an optional test-name filter.
apps/openfit/scripts/e2e-pr.sh -- e2e/tests/dashboard/dashboard.spec.ts --grep 'navigate to logs page'

# The full PR suite and both container restart checks, as in CI.
apps/openfit/scripts/e2e-pr.sh --verify-shutdown

# Reuse the image from a previous build if the source hasn't changed.
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-local --port 3110 -- e2e/tests/dashboard/dashboard.spec.ts
```

The runner builds the same Dockerfile as CI unless given a local `--image`. Every invocation starts a fresh container, lets its start script migrate and seed SQLite, and binds to `127.0.0.1:3100` by default. Set `--port` if that port is busy. With a remote daemon (a non-loopback `tcp://` `DOCKER_HOST`), this runner and `bun run test:smoke` publish on the daemon's network instead, where others can reach the throwaway container during the run, and the runner forwards the local port to it. It generates random, read-only secret files for each run, copies them into the container, and never mounts local data. Everything after `--` goes to the existing Playwright PR projects.

On exit, the runner removes the container and its database. On failure, look for `apps/openfit/test-results/docker-openfit.log` alongside the Playwright diagnostics.
