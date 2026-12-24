#!/usr/bin/env bash
set -euo pipefail

gate="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/ci-gate.sh"
workflow="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.github/workflows/ci.yml"

# CI's push paths decide which pushes reach the Release workflow; PRs use the
# gate's openfit group. They must list the same paths.
push_paths=$(awk '
  /^  push:/ { inside = 1; next }
  /^  [a-z_]+:/ { inside = 0 }
  inside && /^      - "/ { gsub(/^      - "|"$/, ""); sub(/\*\*$/, ""); print }
' "$workflow" | sort)
gate_paths=$(sed -n '/openfit=\$(changed/,/)$/p' "$gate" | tr -s ' \\' '\n' \
  | grep -E '^[.a-z]' | grep -v '^openfit=' | sed 's/)$//' | sort)
[[ -n $push_paths && $push_paths == "$gate_paths" ]] || {
  printf 'ci.yml push paths and the ci-gate.sh openfit group differ:\n%s\n' \
    "$(diff <(printf '%s\n' "$push_paths") <(printf '%s\n' "$gate_paths"))" >&2
  exit 1
}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q -b main
git config user.name 'CI Gate Test'
git config user.email 'ci-gate@example.test'
git config core.hooksPath /dev/null
mkdir -p apps/openfit apps/docs apps/mobile-app
printf 'code\n' > apps/openfit/existing.ts
printf 'docs\n' > apps/docs/existing.md
printf 'mobile\n' > apps/mobile-app/existing.ts
git add .
git commit -qm base

expect_scope() {
  local actual
  actual=$(bash "$gate" pr-scope main "$1")
  [[ $actual == "$2" ]] || {
    printf 'pr-scope %s: expected\n%s\ngot\n%s\n' "$1" "$2" "$actual" >&2
    exit 1
  }
}

none=$'openfit=false\ndocs=false\nmobile_app=false\nvisual=true'

git switch -qc readme
printf 'notes\n' > README.md
git add README.md
git commit -qm readme

# Changes on main after the branch point don't count toward the PR.
git switch -q main
printf 'unrelated main change\n' > apps/openfit/another.ts
git add apps/openfit/another.ts
git commit -qm 'advance main'
expect_scope readme "$none"

git switch -qc openfit main
git rm -q apps/openfit/existing.ts
git commit -qm 'remove openfit code'
expect_scope openfit $'openfit=true\ndocs=false\nmobile_app=false\nvisual=true'

git switch -qc gate-script main
mkdir -p scripts
printf 'gate\n' > scripts/ci-gate.sh
git add scripts
git commit -qm 'change gate script'
expect_scope gate-script $'openfit=true\ndocs=false\nmobile_app=false\nvisual=true'

git switch -qc docs main
printf 'more docs\n' >> apps/docs/existing.md
git commit -qam 'change docs'
expect_scope docs $'openfit=false\ndocs=true\nmobile_app=false\nvisual=true'

git switch -qc mobile main
printf 'more mobile\n' >> apps/mobile-app/existing.ts
git commit -qam 'change mobile'
expect_scope mobile $'openfit=false\ndocs=false\nmobile_app=true\nvisual=true'

# The deployment, image, lint and install inputs run the openfit group.
for input in deploy/compose.yaml .dockerignore biome.json bunfig.toml; do
  branch=openfit-${input//[^a-z]/-}
  git switch -qc "$branch" main
  mkdir -p "$(dirname "$input")"
  printf 'input\n' > "$input"
  git add "$input"
  git commit -qm "change $input"
  expect_scope "$branch" $'openfit=true\ndocs=false\nmobile_app=false\nvisual=true'
done

# Shared inputs run every group.
for shared in package.json bun.lock turbo.json .github/workflows/ci.yml; do
  branch=shared-${shared//[^a-z]/-}
  git switch -qc "$branch" main
  mkdir -p "$(dirname "$shared")"
  printf 'shared\n' > "$shared"
  git add "$shared"
  git commit -qm "change $shared"
  expect_scope "$branch" $'openfit=true\ndocs=true\nmobile_app=true\nvisual=true'
done

expect_failure() {
  local diagnostic=$1
  shift
  if bash "$gate" "$@" >"$tmp/stdout" 2>"$tmp/stderr"; then
    printf 'expected failure: %s\n' "$diagnostic" >&2
    exit 1
  fi
  grep -Fq "$diagnostic" "$tmp/stderr" || {
    printf 'expected %q in stderr, got:\n' "$diagnostic" >&2
    cat "$tmp/stderr" >&2
    exit 1
  }
  test ! -s "$tmp/stdout"
}

expect_failure 'could not determine which paths changed' pr-scope main missing
expect_failure 'usage: ci-gate.sh pr-scope' pr-scope main
expect_failure 'usage: ci-gate.sh {pr-scope|verify}' unknown

# A PR that needs no work jobs passes when they were all skipped.
bash "$gate" verify success Lint=false:skipped Tests=false:skipped Docs=false:skipped Visual=true:success
bash "$gate" verify success Lint=true:success Tests=true:success Docs=true:success Visual=true:success

expect_failure 'usage: ci-gate.sh verify' verify success
for result in failure cancelled skipped ''; do
  expect_failure 'scope job did not succeed' verify "$result" Lint=false:skipped
  expect_failure 'Tests must be success' verify success Lint=true:success "Tests=true:$result"
  expect_failure 'Visual must be success' verify success Lint=false:skipped "Visual=true:$result"
done
for result in success failure cancelled ''; do
  expect_failure 'Docs must be skipped' verify success Lint=true:success "Docs=false:$result"
done
expect_failure 'did not report whether Docs is needed' verify success Docs=:skipped
expect_failure 'did not report whether Docs is needed' verify success Docs=maybe:skipped
expect_failure 'Docs=skipped is not' verify success Docs=skipped

printf 'CI gate tests passed.\n'
