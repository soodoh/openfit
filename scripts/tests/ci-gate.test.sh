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
expect_failure 'usage: ci-gate.sh {pr-scope|verify|changeset}' unknown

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

expect_failure 'usage: ci-gate.sh changeset' changeset main HEAD
expect_failure 'could not determine which paths changed' changeset main missing 'fix: missing ref'

git switch -qc fix-src-no-changeset main
mkdir -p apps/openfit/src
printf 'export const value = 1;\n' > apps/openfit/src/feature.ts
git add apps/openfit/src/feature.ts
git commit -qm 'fix: shipped source without changeset'
expect_failure 'requires an added .changeset/*.md targeting "openfit"' changeset main fix-src-no-changeset 'fix: shipped source without changeset'

# Remaining shipped apps/openfit paths also require a changeset.
for shipped in \
  apps/openfit/src/test/fixtures.ts \
  apps/openfit/db/schema/workouts.ts \
  apps/openfit/public/favicon.svg \
  apps/openfit/Dockerfile \
  apps/openfit/package.json \
  apps/openfit/scripts/start.ts; do
  branch=shipped-${shipped//[^a-z]/-}
  git switch -qc "$branch" main
  mkdir -p "$(dirname "$shipped")"
  printf 'shipped\n' > "$shipped"
  git add "$shipped"
  git commit -qm "fix: change $shipped"
  expect_failure 'requires an added .changeset/*.md targeting "openfit"' changeset main "$branch" "fix(workouts): change $shipped"
done

# Deleted shipped file also requires a changeset.
git switch -qc shipped-base main
mkdir -p apps/openfit/src
printf 'existing\n' > apps/openfit/src/keep.ts
mkdir -p .changeset
printf -- '---\n"openfit": patch\n---\n\nExisting note.\n' > .changeset/existing.md
git add apps/openfit/src/keep.ts .changeset/existing.md
git commit -qm 'chore: add base shipped file and changeset'
git switch -qc delete-shipped shipped-base
git rm -q apps/openfit/src/keep.ts
git commit -qm 'feat!: remove shipped file'
expect_failure 'requires an added .changeset/*.md targeting "openfit"' changeset shipped-base delete-shipped 'feat!: remove shipped file'

# Non-required titles and deps scopes pass without a changeset.
for title in \
  'fix(deps): update lucide-react' \
  'feat(deps): bump framework' \
  'refactor(workouts): simplify cache' \
  'test(workouts): add coverage' \
  'docs: clarify setup' \
  'chore: tidy scripts' \
  'ci: adjust workflow' \
  'build: tweak config' \
  'style: format files'; do
  bash "$gate" changeset main fix-src-no-changeset "$title"
done

# Non-shipped apps/openfit paths pass without a changeset even for feat/fix.
git switch -qc fix-non-shipped main
mkdir -p apps/openfit/src/components apps/openfit/db apps/openfit/e2e/tests apps/openfit/docs apps/openfit/scripts apps/openfit/visual/components .changeset
printf 'test\n' > apps/openfit/src/components/Foo.test.tsx
printf 'test\n' > apps/openfit/src/helper.test.ts
printf 'test\n' > apps/openfit/db/seed.test.ts
printf 'spec\n' > apps/openfit/e2e/tests/flow.spec.ts
printf 'doc\n' > apps/openfit/docs/guide.md
printf 'script\n' > apps/openfit/scripts/visual-test.sh
printf 'visual\n' > apps/openfit/visual/components/Foo.visual.tsx
printf 'readme\n' > .changeset/README.md
git add .
git commit -qm 'fix: non-shipped files only'
bash "$gate" changeset main fix-non-shipped 'fix: non-shipped files only'
bash "$gate" changeset main fix-non-shipped 'feat: non-shipped files only'

# .changeset/README.md does not satisfy the changeset requirement for shipped changes.
git switch -qc fix-readme-only main
mkdir -p apps/openfit/src .changeset
printf 'export const value = 2;\n' > apps/openfit/src/feature.ts
printf 'updated readme\n' > .changeset/README.md
git add apps/openfit/src/feature.ts .changeset/README.md
git commit -qm 'fix: shipped change with README only'
expect_failure 'requires an added .changeset/*.md targeting "openfit"' changeset main fix-readme-only 'fix: shipped change with README only'

# Modifying or renaming an existing changeset does not satisfy the requirement to add one.
git switch -qc fix-modify-existing-changeset shipped-base
printf 'export const keep = 2;\n' > apps/openfit/src/keep.ts
printf -- '---\n"openfit": patch\n---\n\nUpdated existing note.\n' > .changeset/existing.md
git add apps/openfit/src/keep.ts .changeset/existing.md
git commit -qm 'fix: modify existing changeset only'
expect_failure 'requires an added .changeset/*.md targeting "openfit"' changeset shipped-base fix-modify-existing-changeset 'fix: modify existing changeset only'

git switch -qc fix-rename-existing-changeset shipped-base
printf 'export const keep = 2;\n' > apps/openfit/src/keep.ts
git mv .changeset/existing.md .changeset/renamed.md
git add apps/openfit/src/keep.ts
git commit -qm 'fix: rename existing changeset only'
expect_failure 'requires an added .changeset/*.md targeting "openfit"' changeset shipped-base fix-rename-existing-changeset 'fix: rename existing changeset only'

# Changes on base after the branch point do not trigger the requirement.
git switch -qc base-after-branch main
printf 'docs\n' > docs-note.md
git add docs-note.md
git commit -qm 'fix: docs on branch'
git switch -qc base-advanced main
mkdir -p apps/openfit/src
printf 'unrelated\n' > apps/openfit/src/other.ts
git add apps/openfit/src/other.ts
git commit -qm 'fix: unrelated change on base'
bash "$gate" changeset base-advanced base-after-branch 'fix: docs on branch'

commit_shipped_change() {
  local branch=$1 changeset_path=$2 body=$3 msg=$4
  git switch -qc "$branch" main
  mkdir -p apps/openfit/src "$(dirname "$changeset_path")"
  printf 'export const value = 1;\n' > apps/openfit/src/feature.ts
  printf '%s' "$body" > "$changeset_path"
  git add apps/openfit/src/feature.ts "$changeset_path"
  git commit -qm "$msg"
}

# Valid added changesets pass for feat, fix, breaking markers, and patch/minor/major.
for case in \
  'feat: add feature|patch|"openfit"' \
  'feat!: breaking feature|major|"openfit"' \
  'fix(workouts)!: breaking fix|minor|'\''openfit'\''' \
  'fix(workouts): patch fix|patch|openfit'; do
  IFS='|' read -r title bump pkg <<< "$case"
  branch=valid-${title//[^a-z]/-}-${bump}
  commit_shipped_change "$branch" .changeset/change.md \
    "$(printf -- '---\n%s: %s\n---\n\nDescribe the user-facing change.\n' "$pkg" "$bump")" "$title"
  bash "$gate" changeset main "$branch" "$title"
done

# Non-Conventional-Commit PR title fails clearly.
expect_failure 'not a valid Conventional Commit header' changeset main fix-non-shipped 'WIP: bad title'

# Invalid added changeset files fail regardless of whether a changeset is required.
expect_bad_changeset() {
  local name=$1 expected_err=$2 body=$3 branch="invalid-cs-$1"
  commit_shipped_change "$branch" .changeset/change.md "$body" "fix: invalid changeset $name"
  expect_failure "$expected_err" changeset main "$branch" "fix: invalid changeset $name"
  expect_failure "$expected_err" changeset main "$branch" "chore: invalid changeset $name"
}

expect_bad_changeset bad-pkg 'frontmatter must target "openfit" with patch, minor, or major' $'---\n"open-fit": patch\n---\n\nWrong package name.\n'
expect_bad_changeset other-pkg 'frontmatter must target "openfit" with patch, minor, or major' $'---\n"docs": patch\n---\n\nWrong package.\n'
expect_bad_changeset bad-bump 'frontmatter must target "openfit" with patch, minor, or major' $'---\n"openfit": none\n---\n\nInvalid bump.\n'
expect_bad_changeset extra-pkg 'frontmatter must target "openfit" with patch, minor, or major' $'---\n"openfit": patch\n"docs": patch\n---\n\nExtra package.\n'
expect_bad_changeset dup-openfit 'frontmatter must target "openfit" once' $'---\n"openfit": patch\n"openfit": minor\n---\n\nDuplicate entry.\n'
expect_bad_changeset empty-frontmatter 'frontmatter must target "openfit" with patch, minor, or major' $'---\n---\n\nMissing package.\n'
expect_bad_changeset no-open-delim 'must start with YAML frontmatter (---)' $'"openfit": patch\n---\n\nMissing opening delimiter.\n'
expect_bad_changeset no-close-delim 'frontmatter is missing closing ---' $'---\n"openfit": patch\n\nMissing closing delimiter.\n'
expect_bad_changeset empty-body 'must include a non-empty summary after frontmatter' $'---\n"openfit": patch\n---\n\n   \n'
expect_bad_changeset rule-only-body 'must include a non-empty summary after frontmatter' $'---\n"openfit": patch\n---\n\n---\n'
expect_bad_changeset empty-file 'must start with YAML frontmatter (---)' ''

# Invalid modified changeset fails even on a non-required PR title.
git switch -qc invalid-modified-cs shipped-base
printf -- '---\n"openfit": patch\n---\n\n   \n' > .changeset/existing.md
git add .changeset/existing.md
git commit -qm 'chore: blank existing changeset'
expect_failure 'must include a non-empty summary after frontmatter' changeset shipped-base invalid-modified-cs 'chore: blank existing changeset'

# A valid changeset alongside an invalid changeset still fails.
commit_shipped_change mixed-cs .changeset/good.md $'---\n"openfit": patch\n---\n\nValid summary.\n' 'fix: mixed valid and invalid changesets'
printf -- '---\n"open-fit": patch\n---\n\nInvalid summary.\n' > .changeset/bad.md
git add .changeset/bad.md
git commit -q --amend -m 'fix: mixed valid and invalid changesets'
expect_failure '.changeset/bad.md frontmatter must target "openfit"' changeset main mixed-cs 'fix: mixed valid and invalid changesets'

# CRLF line endings, spaces in filename, and horizontal rule in body pass.
commit_shipped_change crlf-and-hr-cs '.changeset/my change.md' \
  $'---\r\n"openfit": patch\r\n---\r\n\r\nSummary line.\r\n\r\n---\r\n\r\nMore detail.\r\n' 'fix: crlf changeset'
bash "$gate" changeset main crlf-and-hr-cs 'fix: crlf changeset'

# Nested markdown under .changeset/ is not treated as a changeset.
commit_shipped_change nested-changeset-md .changeset/nested/note.md $'not a changeset\n' 'fix: nested file under .changeset'
expect_failure 'requires an added .changeset/*.md targeting "openfit"' changeset main nested-changeset-md 'fix: nested file under .changeset'

printf 'CI gate tests passed.\n'
