---

## "openfit": minor

Support clean graceful shutdown on SIGTERM/SIGINT without external startup wrappers. Avoid scheduling ref'd TanStack Query GC timers during SSR, close the SQLite connection cleanly on process exit, install `tini` as the Docker runtime PID 1 init, fail fast in `docker-entrypoint.sh`, and verify graceful shutdown/restart cycles in CI.
