#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf 'CI gate: %s\n' "$*" >&2
  exit 1
}

# Prints whether <base>...<head> touches any of the given paths.
changed() {
  local base=$1 head=$2 status=0
  shift 2
  git diff --quiet --no-ext-diff --no-renames "$base...$head" -- "$@" || status=$?
  case "$status" in
    0) printf 'false' ;;
    1) printf 'true' ;;
    *) fail 'could not determine which paths changed' ;;
  esac
}

case ${1:-} in
  pr-scope)
    [[ $# -eq 3 ]] || fail 'usage: ci-gate.sh pr-scope <base> <head>'
    # Keep the openfit list in sync with CI's push trigger so releases are unchanged.
    openfit=$(changed "$2" "$3" \
      .nvmrc apps/openfit/ deploy/ scripts/ package.json bun.lock turbo.json \
      biome.json bunfig.toml .dockerignore .changeset/ \
      .github/workflows/ci.yml .github/workflows/release.yml)
    docs=$(changed "$2" "$3" \
      apps/docs/ package.json bun.lock turbo.json .github/workflows/ci.yml)
    mobile_app=$(changed "$2" "$3" \
      apps/mobile-app/ package.json bun.lock turbo.json .github/workflows/ci.yml)
    # Visual runs on every PR, without a path filter.
    printf 'openfit=%s\ndocs=%s\nmobile_app=%s\nvisual=true\n' \
      "$openfit" "$docs" "$mobile_app"
    ;;
  verify)
    [[ $# -ge 3 ]] || fail 'usage: ci-gate.sh verify <scope result> <job>=<needed>:<result> ...'
    [[ $2 == success ]] || fail "scope job did not succeed (got $2)"
    shift 2
    for job in "$@"; do
      [[ $job == *=*:* ]] || fail "$job is not <job>=<needed>:<result>"
      name=${job%%=*}
      status=${job#*=}
      needed=${status%%:*}
      result=${status#*:}
      case "$needed" in
        true) expected=success ;;
        false) expected=skipped ;;
        *) fail "scope job did not report whether $name is needed" ;;
      esac
      [[ $result == "$expected" ]] || fail "$name must be $expected (got ${result:-missing})"
    done
    ;;
  *) fail 'usage: ci-gate.sh {pr-scope|verify} ...' ;;
esac
