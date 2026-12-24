#!/usr/bin/env bash
set -euo pipefail

# e2e-pr.sh runs the browsers from the Playwright container when the host can't
# launch WebKit, and prints the end of the app's log only when that explains a
# failure. Every case runs a copy of the script in a throwaway repository, with
# stubs for docker, bun, node and curl.
source_app="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/apps/openfit"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
app="$tmp/repo/apps/openfit"
mkdir -p "$tmp/bin" "$app/scripts"
git init --quiet "$tmp/repo"
cp "$source_app/scripts/e2e-pr.sh" "$source_app/scripts/Dockerfile.visual" "$app/scripts/"

cat > "$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "docker $*" >> "$CALLS"
case $1 in
  create)
    if [[ $* == *run-server* ]]; then echo browser-container; else echo app-container; fi ;;
  port) printf '0.0.0.0:49321\n[::]:49321\n' ;;
  logs)
    if [[ $2 == app-container ]]; then
      printf 'app log line %s\n' {1..50}
    elif [[ ${FAKE_RUNNING:-true} == true ]]; then
      echo 'Listening on ws://0.0.0.0:3000/'
    fi ;;
  inspect)
    if [[ $* == *OOMKilled* ]]; then
      echo "${FAKE_STOP_STATE:-false 0}"
    else
      echo "${FAKE_RUNNING:-true}"
    fi ;;
  rm) [[ ${!#} != "${FAKE_STUCK:-}" ]] ;;
esac
STUB

cat > "$tmp/bin/node" <<'STUB'
#!/usr/bin/env bash
if [[ $* == *webkit.launch* ]]; then
  echo 'webkit probe' >> "$CALLS"
  exit "${FAKE_WEBKIT_STATUS:-0}"
fi
echo /fake/playwright-core
STUB

cat > "$tmp/bin/bun" <<'STUB'
#!/usr/bin/env bash
if [[ $1 == run ]]; then
  echo "playwright $* endpoint=${PW_TEST_CONNECT_WS_ENDPOINT:-} expose=${PW_TEST_CONNECT_EXPOSE_NETWORK:-}" >> "$CALLS"
  if [[ -n ${FAKE_SIGNAL:-} ]]; then kill -s "$FAKE_SIGNAL" "$PPID"; fi
  echo 'playwright report'
  exit "${FAKE_TEST_STATUS:-0}"
fi
# remote-daemon.ts: the daemon host, or with a port, a forwarder.
if [[ -z ${2:-} ]]; then
  echo "${FAKE_DAEMON_HOST:-}"
else
  echo ready
  exec sleep 30
fi
STUB

# shellcheck disable=SC2016 # The stub expands it when it runs.
printf '#!/usr/bin/env bash\nexit "${FAKE_PROBE_STATUS:-0}"\n' > "$tmp/bin/curl"
chmod +x "$tmp/bin/"*

script_args=(--image openfit:test)

# run_case <name> <expected status> [VAR=value ...]
# Leaves the recorded calls in $calls and the script's output in $output.
# A background job starts with SIGINT ignored, which bash cannot trap, so perl
# restores it for the script.
run_case() {
  name=$1
  local want_status=$2 status=0
  shift 2
  : > "$tmp/calls"
  # shellcheck disable=SC2016 # Perl's %SIG, not a shell expansion.
  output=$(cd "$tmp/repo" && env -u GITHUB_ACTIONS -u PW_TEST_CONNECT_WS_ENDPOINT \
    -u PW_TEST_CONNECT_EXPOSE_NETWORK PATH="$tmp/bin:$PATH" CALLS="$tmp/calls" "$@" \
    perl -e '$SIG{INT} = "DEFAULT"; exec @ARGV or die' \
    bash "$app/scripts/e2e-pr.sh" "${script_args[@]}" 2>&1) || status=$?
  calls=$(cat "$tmp/calls")
  [[ $status == "$want_status" ]] || fail "expected status $want_status, got $status"
}

fail() {
  printf '%s: %s\n--- calls\n%s\n--- output\n%s\n' "$name" "$1" "$calls" "$output" >&2
  exit 1
}
expect_call() { grep -Eq -- "$1" <<< "$calls" || fail "no call matching: $1"; }
refuse_call() { if grep -Eq -- "$1" <<< "$calls"; then fail "unexpected call matching: $1"; fi; }

# The log file is saved in full, and the output says where.
expect_log_saved() {
  grep -Fqx "Docker logs: $app/test-results/docker-openfit.log" <<< "$output" ||
    fail 'no "Docker logs:" path in the output'
  [[ $(cat "$app/test-results/docker-openfit.log") == "$(printf 'app log line %s\n' {1..50})" ]] ||
    fail 'docker-openfit.log does not hold the container log'
}
expect_log_tail() {
  [[ $(grep '^app log line ' <<< "$output") == "$(printf 'app log line %s\n' {11..50})" ]] ||
    fail 'expected the last 40 container log lines'
  expect_log_saved
}
refuse_log_lines() {
  if grep -q '^app log line ' <<< "$output"; then fail 'unexpected container log lines'; fi
}

expect_both_removed() {
  expect_call '^docker rm --force --volumes browser-container$'
  expect_call '^docker rm --force --volumes app-container$'
}

image=$(sed -n 's/^FROM \(mcr\.microsoft\.com\/playwright:[^ ]*\).*/\1/p' "$app/scripts/Dockerfile.visual")

run_case 'WebKit launches on the host' 0
expect_call '^playwright run test:e2e:pr endpoint= expose=$'
refuse_call 'run-server'

run_case 'WebKit cannot launch' 0 FAKE_WEBKIT_STATUS=1
expect_call "^docker create .*--publish 127\.0\.0\.1::3000 $image node .*run-server"
expect_call '^docker cp --quiet /fake/playwright-core/\. browser-container:'
expect_call '^playwright run test:e2e:pr endpoint=ws://127\.0\.0\.1:49321/[0-9a-f]{32} expose=<loopback>$'
expect_both_removed

run_case 'tests fail' 1 FAKE_WEBKIT_STATUS=1 FAKE_TEST_STATUS=1
expect_both_removed
# The test report stays at the end of the output.
expect_log_saved
refuse_log_lines
run_case 'interrupted' 130 FAKE_WEBKIT_STATUS=1 FAKE_SIGNAL=INT
expect_both_removed
run_case 'terminated' 143 FAKE_WEBKIT_STATUS=1 FAKE_SIGNAL=TERM
expect_both_removed
run_case 'browser server exits' 1 FAKE_WEBKIT_STATUS=1 FAKE_RUNNING=false
expect_both_removed
refuse_call '^playwright run'
run_case 'browser container cannot be removed' 1 FAKE_WEBKIT_STATUS=1 FAKE_STUCK=browser-container
expect_both_removed
run_case 'app container cannot be removed' 1 FAKE_WEBKIT_STATUS=1 FAKE_STUCK=app-container
expect_both_removed
run_case 'removal failure keeps the interrupt status' 130 FAKE_WEBKIT_STATUS=1 \
  FAKE_SIGNAL=INT FAKE_STUCK=browser-container
expect_both_removed

# Others can reach a remote daemon's ports, and its loopback is out of reach.
run_case 'remote daemon' 0 FAKE_WEBKIT_STATUS=1 FAKE_DAEMON_HOST=daemon.test
expect_call "^docker create .*--publish 3000 $image node "
expect_call ' endpoint=ws://daemon\.test:49321/[0-9a-f]{32} expose=<loopback>$'

# CI installs WebKit's libraries, so it neither probes nor switches browsers.
run_case 'GitHub Actions' 0 FAKE_WEBKIT_STATUS=1 GITHUB_ACTIONS=true
refuse_call 'webkit probe|run-server'
expect_call '^playwright run test:e2e:pr endpoint= expose=$'

run_case 'caller supplies a browser server' 0 FAKE_WEBKIT_STATUS=1 \
  PW_TEST_CONNECT_WS_ENDPOINT=ws://elsewhere.test/
refuse_call 'webkit probe|run-server'
expect_call ' endpoint=ws://elsewhere\.test/ '

# Without a test report, the container log says what went wrong.
run_case 'app exits before it is ready' 1 FAKE_PROBE_STATUS=22 FAKE_RUNNING=false
expect_log_tail
refuse_call '^playwright run'

script_args+=(--verify-shutdown)
run_case 'shutdown checks pass' 0
refuse_log_lines
run_case 'shutdown check fails' 1 FAKE_STOP_STATE='false 137'
expect_call '^playwright run'
expect_log_tail

echo 'e2e-pr.sh tests passed'
