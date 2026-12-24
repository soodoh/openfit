# Run production E2E locally

Use the [Docker E2E runner](../scripts/e2e-pr.sh) to reproduce the CI job against the production app, not the Vite dev server. Run from the repository root with Docker, Bun, Node.js, curl, OpenSSL, installed workspace dependencies, and Playwright Chromium and WebKit (`cd apps/openfit && bunx playwright install chromium webkit`). By default it runs the Chromium projects plus the tests tagged `@webkit` (phone sheets and touch) in iPhone WebKit, as CI does.

```sh
# One spec, with an optional test-name filter.
apps/openfit/scripts/e2e-pr.sh -- e2e/tests/dashboard/dashboard.spec.ts --grep 'navigate to logs page'

# The full PR suite and both container restart checks, as in CI.
apps/openfit/scripts/e2e-pr.sh --verify-shutdown

# Reuse this worktree's image if the source hasn't changed. Replace the number
# with the one in the reference that the build printed.
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-local-1234567890 -- e2e/tests/dashboard/dashboard.spec.ts
```

The runner builds the same Dockerfile as CI unless given a local `--image`. Worktrees can run it at the same time: each run tests the image ID its own build produced, and tags that build `openfit:e2e-local-<number>`, where the number is derived from the worktree's path. Every invocation starts a fresh container, lets its start script migrate and seed SQLite, and binds to a free port on `127.0.0.1`. Pass `--port` to choose the port; the run then fails if it is taken. With a remote daemon (a non-loopback `tcp://` `DOCKER_HOST`), this runner and `bun run test:smoke` publish on the daemon's network instead, where others can reach the throwaway container during the run, and the runner forwards the local port to it. It generates random, read-only secret files for each run, copies them into the container, and never mounts local data. Everything after `--` goes to the existing Playwright PR projects.

## Hosts that can't launch WebKit

Installing WebKit is not enough where its system libraries (such as libgtk-4 and GStreamer) are missing, as on the T3 worker. Before the tests, the runner launches WebKit once. If that fails, it says so and runs every browser, Chromium included, from the official Playwright image pinned in [`Dockerfile.visual`](../scripts/Dockerfile.visual). No setup or flag is needed, and Docker pulls the image on first use.

The runner starts `playwright run-server` there, using the installed `playwright-core`, and the browsers reach the app on the runner's loopback address through that connection. With a remote daemon, the server's port is open on the daemon's network during the run, behind a random endpoint path. The runner removes this container when it exits, including after a failure or interrupt.

GitHub Actions never uses the container: CI installs the libraries with `playwright install --with-deps`. To use your own browser server, set `PW_TEST_CONNECT_WS_ENDPOINT` and `PW_TEST_CONNECT_EXPOSE_NETWORK='<loopback>'`, so its browsers can reach the app. The runner then starts no container of its own.

On exit, the runner removes the app container and its database. On failure, look for `apps/openfit/test-results/docker-openfit.log` alongside the Playwright diagnostics. The runner prints that path, and before it the log's last 40 lines unless the Playwright run itself failed, so that the test report stays in view.
