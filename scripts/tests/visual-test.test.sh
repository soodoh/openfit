#!/usr/bin/env bash
set -euo pipefail

# The visual wrapper refuses --update in CI unless the Visual update workflow
# sets the override. Every case runs with a stub `docker` that stops the script,
# so a case that gets past the guard ends at the stub instead of rendering.
script="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/apps/openfit/scripts/visual-test.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
cat > "$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "docker stub reached" >&2
exit 99
STUB
chmod +x "$tmp/bin/docker"

refusal='Visual references cannot be updated in CI.'
workflow_ref='soodoh/openfit/.github/workflows/visual-update.yml@refs/heads/main'

# run_case <name> <expected status> <expected output> [VAR=value ...] -- <args>
run_case() {
  local name=$1 want_status=$2 want_output=$3 status=0 output
  shift 3
  local -a env_args=()
  while [[ $1 != -- ]]; do
    env_args+=("$1")
    shift
  done
  shift
  output=$(env -u CI -u GITHUB_ACTIONS -u VISUAL_UPDATE_OVERRIDE \
    -u GITHUB_WORKFLOW_REF -u GITHUB_REPOSITORY \
    PATH="$tmp/bin:$PATH" ${env_args[@]+"${env_args[@]}"} bash "$script" "$@" 2>&1) || status=$?
  [[ $status == "$want_status" && $output == *"$want_output"* ]] || {
    printf '%s: expected status %s with "%s", got %s:\n%s\n' \
      "$name" "$want_status" "$want_output" "$status" "$output" >&2
    exit 1
  }
  if [[ $want_output == "$refusal" && $output == *'docker stub reached'* ]]; then
    printf '%s: refused only after reaching docker\n' "$name" >&2
    exit 1
  fi
}

# Locally, --update parses (one or more file filters) and reaches Docker.
run_case 'local update' 99 'docker stub reached' -- components --update signal.visual.tsx
run_case 'local update multiple filters' 99 'docker stub reached' -- app --update home.spec.ts exercises.spec.ts
run_case 'local update rejects option filter' 2 'Usage:' -- app --update --repeat 2 home.spec.ts

# On a real Docker daemon, --update requires native linux/amd64 unless overridden.
cat > "$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
if [[ ${1:-} == info ]]; then
  printf '%s\n' "${FAKE_DOCKER_ARCH:-x86_64}"
  exit 0
fi
echo "docker build reached" >&2
exit 99
STUB
chmod +x "$tmp/bin/docker"

run_case 'native x86_64 daemon allows update' 99 'docker build reached' \
  FAKE_DOCKER_ARCH=x86_64 -- components --update signal.visual.tsx
run_case 'arm64 daemon refuses update' 2 'native linux/amd64 Docker daemon' \
  FAKE_DOCKER_ARCH=aarch64 -- components --update signal.visual.tsx
run_case 'arm64 daemon allows explicit local override' 99 'docker build reached' \
  FAKE_DOCKER_ARCH=aarch64 VISUAL_UPDATE_ALLOW_EMULATED=1 -- components --update signal.visual.tsx
run_case 'arm64 daemon still allows compare mode' 99 'docker build reached' \
  FAKE_DOCKER_ARCH=aarch64 -- components

# Restore simple stub for CI guard cases below.
cat > "$tmp/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "docker stub reached" >&2
exit 99
STUB
chmod +x "$tmp/bin/docker"

# In CI, --update stays refused (exit 2, same message) without the override.
for ci_var in CI=true GITHUB_ACTIONS=true; do
  run_case "$ci_var, no override" 2 "$refusal" "$ci_var" -- app --update exercises.spec.ts
  run_case "$ci_var, override outside the workflow" 2 "$refusal" "$ci_var" \
    VISUAL_UPDATE_OVERRIDE=1 -- app --update exercises.spec.ts
  run_case "$ci_var, workflow ref without override" 2 "$refusal" "$ci_var" \
    GITHUB_REPOSITORY=soodoh/openfit "GITHUB_WORKFLOW_REF=$workflow_ref" \
    -- app --update exercises.spec.ts
  run_case "$ci_var, override from another workflow" 2 "$refusal" "$ci_var" \
    VISUAL_UPDATE_OVERRIDE=1 GITHUB_REPOSITORY=soodoh/openfit \
    GITHUB_WORKFLOW_REF=soodoh/openfit/.github/workflows/ci.yml@refs/heads/main \
    -- app --update exercises.spec.ts
  run_case "$ci_var, override from another repository's workflow" 2 "$refusal" "$ci_var" \
    VISUAL_UPDATE_OVERRIDE=1 GITHUB_REPOSITORY=soodoh/openfit \
    GITHUB_WORKFLOW_REF=someone/else/.github/workflows/visual-update.yml@refs/heads/main \
    -- app --update exercises.spec.ts
  run_case "$ci_var, override without a repository" 2 "$refusal" "$ci_var" \
    VISUAL_UPDATE_OVERRIDE=1 "GITHUB_WORKFLOW_REF=$workflow_ref" \
    -- app --update exercises.spec.ts
  run_case "$ci_var, override value other than 1" 2 "$refusal" "$ci_var" \
    VISUAL_UPDATE_OVERRIDE=true GITHUB_REPOSITORY=soodoh/openfit \
    "GITHUB_WORKFLOW_REF=$workflow_ref" -- app --update exercises.spec.ts
done

# The override from the Visual update workflow parses and reaches Docker.
run_case 'workflow override' 99 'docker stub reached' GITHUB_ACTIONS=true CI=true \
  VISUAL_UPDATE_OVERRIDE=1 GITHUB_REPOSITORY=soodoh/openfit \
  "GITHUB_WORKFLOW_REF=$workflow_ref" -- app --update exercises.spec.ts

# The override never skips the filter requirement.
run_case 'override without a filter' 2 'Usage:' GITHUB_ACTIONS=true CI=true \
  VISUAL_UPDATE_OVERRIDE=1 GITHUB_REPOSITORY=soodoh/openfit \
  "GITHUB_WORKFLOW_REF=$workflow_ref" -- app --update

# Compare mode in CI is unaffected.
run_case 'compare in CI' 99 'docker stub reached' CI=true -- app

# Only the Visual update workflow sets the override; CI's compare jobs never do.
workflows="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/.github/workflows"
setters=$( (grep -l 'VISUAL_UPDATE_OVERRIDE' "$workflows"/*.yml "$workflows"/*.yaml 2>/dev/null || true) | xargs -r -n1 basename)
[[ $setters == visual-update.yml ]] || {
  printf 'VISUAL_UPDATE_OVERRIDE must appear only in visual-update.yml, found: %s\n' "$setters" >&2
  exit 1
}

echo 'visual-test.sh guard tests passed'
