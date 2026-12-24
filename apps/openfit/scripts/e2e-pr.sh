#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s [--image <local-image>] [--port <port>] [--verify-shutdown] [-- <Playwright args...>]\n' "$0"
  printf 'Without --image it builds one; without --port it picks a free one.\n'
  printf 'An explicit Playwright --project replaces the default projects (Chromium, plus @webkit tests in iPhone WebKit).\n'
  printf 'Where the host cannot launch WebKit, every browser runs in the official Playwright container.\n'
}

invalid_usage() {
  usage >&2
  exit 2
}

image=
port=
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

for command in docker bun node curl openssl; do
  if ! command -v "$command" >/dev/null; then
    echo "Required command not found: $command" >&2
    exit 1
  fi
done

root=$(git rev-parse --show-toplevel)
app="$root/apps/openfit"
log="$app/test-results/docker-openfit.log"
container=
browser_server=
forwarder=
in_playwright=false
secrets=$(mktemp -d)
forwarder_output=$(mktemp)
built_id_file=$(mktemp)
rm -f -- "$log"

# shellcheck disable=SC2329 # Invoked by the EXIT trap.
remove_container() {
  docker rm --force --volumes "$1" >/dev/null && return
  echo "Could not remove E2E container: $1" >&2
  return 1
}

# shellcheck disable=SC2329 # Invoked by the EXIT trap.
cleanup() {
  local status=$?
  rm -rf -- "$secrets" "$forwarder_output" "$built_id_file"
  if [[ -n $forwarder ]]; then kill "$forwarder" 2>/dev/null || true; fi
  if [[ -n $container ]]; then
    if (( status != 0 )); then
      if mkdir -p "$(dirname "$log")" && docker logs "$container" > "$log" 2>&1; then
        # A failed test run has its own report, which the log would push out of view.
        if [[ $in_playwright == false ]]; then tail -n 40 "$log" >&2; fi
        echo "Docker logs: $log" >&2
      fi
    fi
    remove_container "$container" || (( status )) || status=1
  fi
  if [[ -n $browser_server ]]; then
    remove_container "$browser_server" || (( status )) || status=1
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ -z $image ]]; then
  echo 'Building the production OpenFit image for E2E…'
  build_log="$app/test-results/docker-build.log"
  mkdir -p "$(dirname "$build_log")"
  # Worktrees share one Docker daemon, so each gets its own tag to reuse, and
  # this run uses the image ID, which no other build can move.
  reference="openfit:e2e-local-$(printf '%s' "$root" | cksum | cut -d ' ' -f 1)"
  if ! docker build --tag "$reference" --iidfile "$built_id_file" --file "$app/Dockerfile" "$root" > "$build_log" 2>&1; then
    tail -n 40 "$build_log" >&2
    echo "The E2E image did not build. Full log: $build_log" >&2
    exit 1
  fi
  image=$(< "$built_id_file")
  echo "To rerun this build while the source is unchanged, pass: --image $reference"
fi

# A fresh container owns all database state. Never mount local data or load its
# credentials: every run generates its own random, read-only secret files.
openssl rand -base64 48 | tr -d '\n' > "$secrets/better_auth_secret"
# The sign-in form asks for upper and lower case, a digit and a special character.
E2E_ADMIN_PASSWORD="$(openssl rand -hex 24)Aa1!"
printf '%s' "$E2E_ADMIN_PASSWORD" > "$secrets/admin_password"
chmod 0444 "$secrets"/*
chmod 0755 "$secrets"
export E2E_ADMIN_USER=e2e-admin@example.com E2E_ADMIN_PASSWORD
export OPENFIT_ADMIN_USER="$E2E_ADMIN_USER"
export OPENFIT_BETTER_AUTH_SECRET_FILE=/run/secrets/better_auth_secret
export OPENFIT_ADMIN_PASSWORD_FILE=/run/secrets/admin_password
export OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS=true BETTER_AUTH_TELEMETRY=0
# e2e/fixtures/base.fixture.ts gives each test its own x-e2e-client-ip, so rapid
# auth tests get separate rate-limit buckets. OpenFit reads that header only from
# OPENFIT_TRUSTED_PROXIES. Trusting every proxy is safe enough for a disposable
# container with random credentials: it is reachable only from 127.0.0.1, or,
# with a remote daemon, from that daemon's network for the length of the run.
export OPENFIT_TRUSTED_PROXIES=0.0.0.0/0,::/0 OPENFIT_CLIENT_IP_HEADER=x-e2e-client-ip

daemon_host=$(bun "$app/scripts/remote-daemon.ts")

# A remote daemon's loopback is out of reach, so publish on its network and
# forward the local port there: the app stays at $E2E_BASE_URL, as in CI.
forward_port() {
  : > "$forwarder_output"
  bun "$app/scripts/remote-daemon.ts" "$port" > "$forwarder_output" &
  forwarder=$!
  # Wait, so that a taken local port fails here instead of probing its owner.
  until grep -qx ready "$forwarder_output"; do
    if ! kill -0 "$forwarder" 2>/dev/null; then
      echo "Could not forward 127.0.0.1:$port to the Docker daemon at $daemon_host." >&2
      return 1
    fi
    sleep 0.1
  done
}

# Fails if the port is taken, here or on the daemon.
start_app() {
  local publish="127.0.0.1:$port:3000"
  export E2E_BASE_URL="http://127.0.0.1:$port"
  export OPENFIT_ORIGIN="$E2E_BASE_URL"
  if [[ -n $daemon_host ]]; then
    publish="$port:3000"
    forward_port || return 1
  fi
  # Create before starting so cleanup also covers a failed start.
  container=$(docker create --pull never --publish "$publish" \
    --env OPENFIT_ORIGIN --env OPENFIT_BETTER_AUTH_SECRET_FILE --env BETTER_AUTH_TELEMETRY \
    --env OPENFIT_ADMIN_USER --env OPENFIT_ADMIN_PASSWORD_FILE \
    --env OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS \
    --env OPENFIT_TRUSTED_PROXIES --env OPENFIT_CLIENT_IP_HEADER \
    "$image") || exit 1
  # Copied rather than bind-mounted, so it works with any Docker daemon. The files
  # arrive root-owned and read-only; the runtime user (UID 1000) can only read them.
  docker cp --quiet "$secrets/." "$container:/run/secrets" || exit 1
  docker start "$container" >/dev/null
}

if [[ -n $port ]]; then
  start_app || exit 1
else
  # A port picked here may be in use, so try a few. They stay below the ranges
  # that the OS and Docker assign from, so --verify-shutdown can rebind one.
  for attempt in 1 2 3 4 5; do
    port=$((20000 + RANDOM % 10000))
    if start_app; then break; fi
    if (( attempt == 5 )); then
      echo 'Could not start the E2E container in 5 attempts on different ports.' >&2
      exit 1
    fi
    if [[ -n $container ]]; then
      docker rm --force --volumes "$container" >/dev/null
      container=
    fi
    if [[ -n $forwarder ]]; then
      kill "$forwarder" 2>/dev/null || true
      forwarder=
    fi
  done
fi

probe() {
  curl --noproxy 127.0.0.1 --fail --silent --max-time 5 --output /dev/null "$E2E_BASE_URL$1"
}

wait_for_app() {
  local deadline=$((SECONDS + $1))
  local check_home=${2:-false}
  until probe /health/ready && { [[ $check_home == false ]] || probe /; }; do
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

# Runs a Playwright server in the official image, at the tag the visual tests pin,
# and points the test run at it. Its browsers reach the app on this machine's
# loopback address through the connection, so $E2E_BASE_URL stays as it is.
start_browser_server() {
  local browser_image playwright_core endpoint_path browser_port deadline
  local browser_publish=127.0.0.1::3000
  if [[ -n $daemon_host ]]; then browser_publish=3000; fi
  browser_image=$(awk '$1 == "FROM" && $2 ~ /\/playwright:/ { print $2 }' scripts/Dockerfile.visual)
  if [[ -z $browser_image ]]; then
    echo 'No Playwright image found in scripts/Dockerfile.visual.' >&2
    return 1
  fi
  echo "WebKit can't launch on this host. Running the browsers in $browser_image…"
  # The image has the browsers but not the server, so copy in the installed
  # package: it always matches the client's version.
  # shellcheck disable=SC2016 # A JavaScript template literal, not a shell expansion.
  playwright_core=$(node -e '
    let from = require;
    let manifest;
    for (const name of ["@playwright/test", "playwright", "playwright-core"]) {
      manifest = from.resolve(`${name}/package.json`);
      from = require("node:module").createRequire(manifest);
    }
    console.log(require("node:path").dirname(manifest));
  ')
  # Others can reach a remote daemon's port, so the endpoint path is a secret.
  endpoint_path="/$(openssl rand -hex 16)"
  browser_server=$(docker create --init --shm-size=1g --publish "$browser_publish" "$browser_image" \
    node /tmp/playwright-core/cli.js run-server --host 0.0.0.0 --port 3000 --path "$endpoint_path")
  docker cp --quiet "$playwright_core/." "$browser_server:/tmp/playwright-core"
  docker start "$browser_server" >/dev/null

  deadline=$((SECONDS + 60))
  until [[ $(docker logs "$browser_server" 2>&1) == *'Listening on'* ]]; do
    if [[ $(docker inspect --format '{{.State.Running}}' "$browser_server") != true ]] || (( SECONDS >= deadline )); then
      docker logs "$browser_server" >&2 || true
      echo 'The Playwright browser server did not start.' >&2
      return 1
    fi
    sleep 0.2
  done

  browser_port=$(docker port "$browser_server" 3000/tcp)
  browser_port=${browser_port%%$'\n'*}
  export PW_TEST_CONNECT_WS_ENDPOINT="ws://${daemon_host:-127.0.0.1}:${browser_port##*:}$endpoint_path"
  export PW_TEST_CONNECT_EXPOSE_NETWORK='<loopback>'
}

wait_for_app 180
cd "$app"
# Without WebKit's system libraries the host downloads WebKit but can't launch it.
# CI installs them, and should fail rather than switch browsers if that breaks.
if [[ -z ${PW_TEST_CONNECT_WS_ENDPOINT:-} && -z ${GITHUB_ACTIONS:-} ]] &&
  ! node -e 'require("@playwright/test").webkit.launch().then((browser) => browser.close())' >/dev/null 2>&1; then
  start_browser_server
fi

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
in_playwright=true
CI=true bun run "$runner" "$@"
in_playwright=false

if [[ $verify_shutdown == true ]]; then
  for cycle in 1 2; do
    probe /
    probe /health/ready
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
