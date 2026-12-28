#!/usr/bin/env bash
set -euo pipefail

usage() {
  printf 'Usage: %s {components|app} [--update <test-file> ...]\n       %s {components|app} [test-file-filter]\n       %s app --repeat <count> [test-file-filter]\n' "$0" "$0" "$0" >&2
  exit 2
}

suite=${1:-}
case "$suite" in
  components) references=visual/components/__screenshots__ ;;
  app) references=e2e/visual/__screenshots__ ;;
  *) usage ;;
esac
shift

mode=none
if [[ ${1:-} == --update ]]; then
  # Only the owner-dispatched Visual update workflow may update in CI. This
  # guards against accidents, not attackers: never set the override elsewhere.
  if [[ -n ${CI:-} || -n ${GITHUB_ACTIONS:-} ]]; then
    [[ ${VISUAL_UPDATE_OVERRIDE:-} == 1 && -n ${GITHUB_REPOSITORY:-} &&
      ${GITHUB_WORKFLOW_REF:-} == "$GITHUB_REPOSITORY/.github/workflows/visual-update.yml@"* ]] || {
      echo "Visual references cannot be updated in CI." >&2
      exit 2
    }
  fi
  mode=all
  shift
  [[ $# -ge 1 ]] || usage
  for arg in "$@"; do
    [[ -n $arg && $arg != -* ]] || usage
  done
fi

repeat_each=
if [[ $mode == none ]]; then
  if [[ ${1:-} == --repeat ]]; then
    [[ $suite == app && ${2:-} =~ ^[1-9][0-9]*$ ]] || usage
    repeat_each=$2
    shift 2
  fi
  [[ $# -le 1 && ${1:-} != -* ]] || usage
fi

if [[ $mode == all ]]; then
  docker_arch=$(docker info --format '{{.Architecture}}')
  if [[ $docker_arch != x86_64 && $docker_arch != amd64 && ${VISUAL_UPDATE_ALLOW_EMULATED:-} != 1 ]]; then
    printf 'Visual references must be updated on a native linux/amd64 Docker daemon (daemon architecture: %s).\nUse a native linux/amd64 runner (such as T3 Code), dispatch Visual update, or set VISUAL_UPDATE_ALLOW_EMULATED=1 locally.\n' "$docker_arch" >&2
    exit 2
  fi
fi

cd "$(git rev-parse --show-toplevel)"
app=apps/openfit
output="$app/visual-results/$suite"
context=$(mktemp -d)
container=
# shellcheck disable=SC2329 # Invoked by the EXIT trap.
cleanup() {
  if [[ -n $container ]]; then docker rm -f "$container" >/dev/null; fi
  rm -rf "$context"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Cache the dependency install without sending the checkout or local .env files
# to the build. The runner gets a separate, disposable copy of the source.
for file in package.json bun.lock apps/{openfit,docs,mobile-app}/package.json; do
  mkdir -p "$context/$(dirname "$file")"
  cp "$file" "$context/$file"
done
image=$(docker build --platform linux/amd64 --quiet \
  -f "$app/scripts/Dockerfile.visual" "$context")

container=$(docker create --platform linux/amd64 --init --shm-size=1g \
  --network none --workdir /repo/$app "$image" bash -euc '
    suite=$1
    mode=$2
    repeat_each=$3
    shift 3
    mkdir -p "visual-results/$suite"
    if [[ $mode == none ]]; then export CI=true; fi
    if [[ $suite == components ]]; then
      bun run catalog:build
      exec bun run vitest run --config vitest.visual.config.ts --update="$mode" "$@"
    fi

    export VITE_APP_URL=http://127.0.0.1:3200
    export OPENFIT_ORIGIN="$VITE_APP_URL"
    export BETTER_AUTH_TELEMETRY=0
    export OPENFIT_DATA_DIR="$(mktemp -d)/visual"
    # A random, read-only secret file for this run only.
    secret=$(mktemp)
    bun -e "process.stdout.write(require(\"node:crypto\").randomBytes(48).toString(\"base64url\"))" > "$secret"
    chmod 0400 "$secret"
    export OPENFIT_BETTER_AUTH_SECRET_FILE="$secret"
    bun run build
    if [[ -n $repeat_each ]]; then set -- "--repeat-each=$repeat_each" "$@"; fi
    exec bun run playwright test --config playwright.visual.config.ts --update-snapshots="$mode" "$@"
  ' visual "$suite" "$mode" "$repeat_each" "$@")

# Read working-tree versions (including new files) but never local env files,
# dependencies, test outputs or data. Deleted files must stay deleted.
git ls-files -z --deduplicate --cached --others --exclude-standard -- "$app" | (
  while IFS= read -r -d '' file; do
    if [[ -f $file ]]; then printf '%s\0' "$file"; fi
  done
) | COPYFILE_DISABLE=1 tar --no-xattrs --no-acls -cf - --null -T - | docker cp - "$container:/repo"

rm -rf "$output"
mkdir -p "$output"
status=0
docker start --attach "$container" || status=$?
docker cp "$container:/repo/$output/." "$output"
if [[ $status == 0 && $mode == all ]]; then
  mkdir -p "$app/$references"
  docker cp "$container:/repo/$app/$references/." "$app/$references"
fi
exit "$status"
