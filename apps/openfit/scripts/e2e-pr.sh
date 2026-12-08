#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s [--image <local-image>] [--port <port>] [--verify-shutdown] [-- <Playwright args...>]\n' "$0"
  printf 'An explicit Playwright --project replaces the default projects (Chromium, plus @webkit tests in iPhone WebKit).\n'
}

invalid_usage() {
  usage >&2
  exit 2
}

image=
port=3100
verify_shutdown=false
while (( $# )); do
  case $1 in
    --image)
      [[ -n ${2:-} && $2 != -* ]] || invalid_usage
      image=$2
      shift 2
      ;;
    --port)
      [[ ${2:-} =~ ^[1-9][0-9]{3,4}$ ]] || invalid_usage
      port=$2
      (( port >= 1024 && port <= 65535 )) || invalid_usage
      shift 2
      ;;
    --verify-shutdown) verify_shutdown=true; shift ;;
    --help) usage; exit 0 ;;
    --) shift; break ;;
    *) invalid_usage ;;
  esac
done

for command in docker bun curl openssl; do
  if ! command -v "$command" >/dev/null; then
    echo "Required command not found: $command" >&2
    exit 1
  fi
done

root=$(git rev-parse --show-toplevel)
app="$root/apps/openfit"
log="$app/test-results/docker-openfit.log"
container=
rm -f -- "$log"

# shellcheck disable=SC2329 # Invoked by the EXIT trap.
cleanup() {
  local status=$?
  if [[ -z $container ]]; then return; fi
  if (( status != 0 )); then
    if mkdir -p "$(dirname "$log")" && docker logs "$container" > "$log" 2>&1; then
      tail -n 40 "$log" >&2
      echo "Docker logs: $log" >&2
    fi
  fi
  if ! docker rm --force --volumes "$container" >/dev/null; then
    echo "Could not remove E2E container: $container" >&2
    if (( status == 0 )); then exit 1; fi
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ -z $image ]]; then
  echo 'Building the production OpenFit image for E2E…'
  build_log="$app/test-results/docker-build.log"
  mkdir -p "$(dirname "$build_log")"
  if ! docker build --tag openfit:e2e-local --file "$app/Dockerfile" "$root" > "$build_log" 2>&1; then
    tail -n 40 "$build_log" >&2
    echo "The E2E image did not build. Full log: $build_log" >&2
    exit 1
  fi
  image=openfit:e2e-local
fi

# A fresh container owns all database state. Never mount local data or load its credentials.
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
export BETTER_AUTH_SECRET
export E2E_BASE_URL="http://127.0.0.1:$port"
export BETTER_AUTH_BASE_URL="$E2E_BASE_URL"
export ADMIN_USER=e2e-admin@example.com ADMIN_PASSWORD='e2e-admin-password-123!'
export SKIP_EXERCISE_IMAGE_DOWNLOADS=true BETTER_AUTH_TELEMETRY=0
# e2e/fixtures/base.fixture.ts gives each test its own x-e2e-client-ip, so rapid
# auth tests get separate rate-limit buckets. OpenFit reads that header only from
# TRUSTED_PROXIES; this container is reachable only from 127.0.0.1.
export TRUSTED_PROXIES=0.0.0.0/0,::/0 CLIENT_IP_HEADER=x-e2e-client-ip

# Create before starting so cleanup also covers a failed start (e.g. port in use).
container=$(docker create --pull never --publish "127.0.0.1:$port:3000" \
  --env BETTER_AUTH_BASE_URL --env BETTER_AUTH_SECRET --env BETTER_AUTH_TELEMETRY \
  --env ADMIN_USER --env ADMIN_PASSWORD --env SKIP_EXERCISE_IMAGE_DOWNLOADS \
  --env TRUSTED_PROXIES --env CLIENT_IP_HEADER \
  "$image")
docker start "$container" >/dev/null

probe() {
  curl --noproxy 127.0.0.1 --fail --silent --max-time 5 --output /dev/null "$E2E_BASE_URL$1"
}

wait_for_app() {
  local deadline=$((SECONDS + $1))
  local check_home=${2:-false}
  until probe /api/health && { [[ $check_home == false ]] || probe /; }; do
    if [[ $(docker inspect --format '{{.State.Running}}' "$container") != true ]]; then
      echo 'The E2E container exited before OpenFit was ready.' >&2
      return 1
    fi
    if (( SECONDS >= deadline )); then
      echo "OpenFit was not ready at $E2E_BASE_URL after $1 seconds." >&2
      return 1
    fi
    sleep 1
  done
}

wait_for_app 180
cd "$app"
# Playwright accumulates --project flags. Use its unfiltered script when
# callers supply their own project selection instead of adding to the PR lane.
runner=test:e2e:pr
for arg in "$@"; do
  case $arg in
    --project|--project=*) runner=test:e2e; break ;;
    --) break ;;
  esac
done

# Use the CI browser settings, including its single worker, retries, and no Vite server.
CI=true bun run "$runner" "$@"

if [[ $verify_shutdown == true ]]; then
  for cycle in 1 2; do
    probe /
    probe /api/health
    docker stop --timeout 10 "$container" >/dev/null
    state=$(docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' "$container")
    echo "Shutdown cycle $cycle: OOMKilled and ExitCode = $state"
    if [[ $state != 'false 0' ]]; then
      echo 'Expected graceful shutdown with exit code 0 and no OOM kill.' >&2
      exit 1
    fi
    docker start "$container" >/dev/null
    wait_for_app 60 true
  done
fi
