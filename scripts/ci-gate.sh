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

tmp_diff=''
trap '[[ -n $tmp_diff ]] && rm -f "$tmp_diff"' EXIT

is_shipped_openfit_path() {
  case "$1" in
    apps/openfit/src/*.test.ts | apps/openfit/src/*.test.tsx) return 1 ;;
    apps/openfit/src/*) return 0 ;;
    apps/openfit/db/*.test.ts) return 1 ;;
    apps/openfit/db/*) return 0 ;;
    apps/openfit/public/* | apps/openfit/Dockerfile | apps/openfit/package.json | apps/openfit/scripts/start.ts) return 0 ;;
    *) return 1 ;;
  esac
}

is_changeset_file() {
  [[ $1 =~ ^\.changeset/[^/]+\.md$ && $1 != .changeset/README.md ]]
}

validate_changeset_file() {
  local head=$1 path=$2 content reason
  content=$(git show "$head:$path" 2>/dev/null) \
    || fail "could not read $path at $head"

  if ! reason=$(printf '%s\n' "$content" | awk '
    {
      sub(/\r$/, "")
    }
    NR == 1 {
      if ($0 != "---") {
        print "must start with YAML frontmatter (---)"
        failed = 1
        exit 1
      }
      in_frontmatter = 1
      next
    }
    in_frontmatter {
      if ($0 == "---") {
        in_frontmatter = 0
        next
      }
      if ($0 ~ /^[[:space:]]*$/) {
        next
      }
      if ($0 ~ /^("openfit"|'\''openfit'\''|openfit):[[:space:]]+(patch|minor|major)[[:space:]]*$/) {
        if (matched) {
          if (invalid == "") {
            invalid = "frontmatter must target \"openfit\" once"
          }
          next
        }
        matched = 1
        next
      }
      if (invalid == "") {
        invalid = "frontmatter must target \"openfit\" with patch, minor, or major (got: " $0 ")"
      }
      next
    }
    !in_frontmatter && $0 !~ /^[-*_[:space:]]*$/ {
      has_body = 1
    }
    END {
      if (failed) {
        exit 1
      }
      if (in_frontmatter) {
        print "frontmatter is missing closing ---"
        exit 1
      }
      if (invalid != "") {
        print invalid
        exit 1
      }
      if (!matched) {
        print "frontmatter must target \"openfit\" with patch, minor, or major"
        exit 1
      }
      if (!has_body) {
        print "must include a non-empty summary after frontmatter"
        exit 1
      }
    }
  '); then
    fail "$path $reason"
  fi
}

check_changeset() {
  local base=$1 head=$2 pr_title=$3
  local LC_ALL=C
  local type='' scope=''
  local requires_changeset=false touches_shipped=false has_added_changeset=false
  local status old_path path

  if [[ $pr_title =~ ^([a-z]+)(\(([a-z0-9]+(-[a-z0-9]+)*)\))?!?:[[:space:]]+. ]]; then
    type=${BASH_REMATCH[1]}
    scope=${BASH_REMATCH[3]:-}
  else
    fail "PR title is not a valid Conventional Commit header: $pr_title"
  fi

  if [[ ($type == feat || $type == fix) && $scope != deps ]]; then
    requires_changeset=true
  fi

  tmp_diff=$(mktemp)
  git diff --name-status -z --no-ext-diff -M "$base...$head" >"$tmp_diff" \
    || fail 'could not determine which paths changed'

  while IFS= read -r -d '' status; do
    case "$status" in
      R* | C*)
        IFS= read -r -d '' old_path
        IFS= read -r -d '' path
        if is_shipped_openfit_path "$old_path" || is_shipped_openfit_path "$path"; then
          touches_shipped=true
        fi
        if is_changeset_file "$path"; then
          if ! is_changeset_file "$old_path" && [[ $status == R* ]]; then
            has_added_changeset=true
          fi
          validate_changeset_file "$head" "$path"
        fi
        ;;
      *)
        IFS= read -r -d '' path
        if is_shipped_openfit_path "$path"; then
          touches_shipped=true
        fi
        if is_changeset_file "$path"; then
          if [[ $status == A ]]; then
            has_added_changeset=true
          fi
          if [[ $status == A || $status == M ]]; then
            validate_changeset_file "$head" "$path"
          fi
        fi
        ;;
    esac
  done <"$tmp_diff"

  if [[ $requires_changeset == true && $touches_shipped == true && $has_added_changeset == false ]]; then
    fail "$pr_title touches shipped apps/openfit files and requires an added .changeset/*.md targeting \"openfit\""
  fi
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
  changeset)
    [[ $# -eq 4 ]] || fail 'usage: ci-gate.sh changeset <base> <head> <pr-title>'
    check_changeset "$2" "$3" "$4"
    ;;
  *) fail 'usage: ci-gate.sh {pr-scope|verify|changeset} ...' ;;
esac
