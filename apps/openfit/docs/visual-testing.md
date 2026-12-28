# Visual regression testing

The [visual pilot (#79)](https://github.com/soodoh/openfit/issues/79) introduced these compare-only suites. They supplement, not replace, the existing unit and behavioral Playwright checks. See [Tempo foundations evidence](tempo-foundations.md) for #80, [Tempo shared controls evidence](tempo-shared-controls.md) for #81, [Tempo signed-in shell evidence](tempo-signed-in-shell.md) for #82, [Tempo Active workout evidence](tempo-active-workout.md) for #83, [Tempo Logs evidence](tempo-logs.md) for #84, [Tempo Signal charts evidence](tempo-signal-charts.md) for #85, [Tempo Login evidence](tempo-login.md) for #87, [Tempo Routines evidence](tempo-routines.md) for #88, [Tempo Exercises evidence](tempo-exercises.md) for #89, [Tempo Profile evidence](tempo-profile.md) for #90, [Tempo Admin evidence](tempo-admin.md) for #91, and [Tempo Dashboard evidence](tempo-dashboard.md) for #86.

Each test file is the source of truth for what it captures.

- Vitest browser mode (`components`): tests in [`visual/components/`](../visual/components/), references in [`visual/components/__screenshots__/`](../visual/components/__screenshots__/).
- Playwright (`app`): tests in [`e2e/visual/`](../e2e/visual/), references in [`e2e/visual/__screenshots__/`](../e2e/visual/__screenshots__/).

## Compare or update

Run from the repository root with Docker. Use a native Linux/amd64 Docker daemon (such as CI or the home-lab T3 Code runner) when generating references. Docker’s Linux/amd64 emulation on ARM can differ by an antialiased pixel even with the same image and Chromium build, so `--update` refuses non-`amd64` daemons unless `VISUAL_UPDATE_ALLOW_EMULATED=1` is set explicitly. The first run downloads the image and installs locked dependencies.

```sh
# Compare only; a mismatch or missing reference is an error.
apps/openfit/scripts/visual-test.sh components
apps/openfit/scripts/visual-test.sh app

# Reproduce an app flake in one build; compare only.
apps/openfit/scripts/visual-test.sh app --repeat 6 signin.spec.ts

# Explicit local/T3 generation/update, limited to one or more named test files.
apps/openfit/scripts/visual-test.sh components --update <test-file>
apps/openfit/scripts/visual-test.sh app --update <test-file>
```

`--repeat` runs each selected app test at each viewport in one build. If actual captures at the same viewport differ from one another, stabilize the capture before refreshing references.

Playwright updates the named app case for both widths. Inspect each candidate against the intended UI, review the Git diff, then rerun the compare commands. Commit only the affected reviewed PNGs with the change; never commit the failure output. Do not copy or regenerate historical screenshots under `src/**/__screenshots__/` or `.vitest-attachments/`; retire them separately.

The `CI` workflow runs `Visual / components` and `Visual / app` on every PR targeting `main`, without a path filter, and on pushes to `main`. It passes no update flag and keeps existing behavior workflows unchanged. The wrapper rejects `--update` in CI and does not export references in compare mode. The one exception is the `Visual update` workflow below. Both jobs feed `CI gate`, which `main`’s ruleset requires along with `PR title`.

## Visual update workflow

Agents running on a native `linux/amd64` Docker daemon (such as the home-lab T3 Code runner) should run `visual-test.sh <suite> --update <filter>` directly, visually inspect the updated PNGs, rerun compare mode, and commit the refreshed references in the PR.

Use `Visual update` as the owner-dispatched fallback when a PR changes the UI and its references cannot be generated on a native `linux/amd64` Docker daemon (for example, a PR authored locally on an ARM Mac). Only the owner (`soodoh`) dispatches it, from `main`: Actions → Visual update → Run workflow.

| Input    | Meaning                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------- |
| `pr`     | Number of an open PR whose head branch is in this repository. Forks and closed PRs are refused.   |
| `suite`  | `components` or `app`.                                                                            |
| `filter` | One test file name that exists in that suite, such as `signal.visual.tsx` or `exercises.spec.ts`. |

It renders the PR head commit on a GitHub-hosted Linux/amd64 runner with `visual-test.sh <suite> --update <filter>`, in a job with a read-only token and no secrets. The wrapper runs from the commit the workflow was dispatched at (`main`), not from the PR, so PRs branched before the workflow existed work without updating their branch. A dispatch by anyone but the owner, or from another ref, fails in the first job with a message. A second job then commits only the PNGs that changed, as `test(visual): refresh <filter> references`, and pushes to the PR branch without force. It accepts only `.png` files in the suite's references directory inside a `<filter>` directory (`visual/components/__screenshots__/<file>/` or `e2e/visual/__screenshots__/<project>/<file>/`), and runs nothing from the PR. The deploy key push re-runs CI. If nothing changed, the run says so and makes no commit. If the branch moved after rendering, the push fails; dispatch again.

The step summary and a PR comment list every changed PNG. Reviewers still inspect the PNG diff against the intended UI before merging.

The workflow sets `VISUAL_UPDATE_OVERRIDE=1`, and the wrapper honours it only when `GITHUB_WORKFLOW_REF` is this repository’s `visual-update.yml`. That guards against accidents, not attackers: never set the override anywhere else.

## Capture inputs

- [`Dockerfile.visual`](../scripts/Dockerfile.visual) pins the Linux/amd64 Ubuntu 24.04 (Noble) Playwright image by digest, including its system fonts and Playwright 1.66.1's bundled Chromium 161.0.8219.4 (revision 1260), plus Bun 1.5.0. Keep the image and Playwright version in `bun.lock` in sync. Changes to the image or fonts need explicit reference review.
- Both runners use headless Chromium, `en-US`, `UTC` and DPR 1. Both runners disable partial rasterization, and the app runner also disables GPU compositing. Painting whole tiles avoids rounded-edge differences when Chromium reuses tiles after a layout change: in the app, the provider-status response; in components, opening a disclosure or a late hover repaint. With partial raster toggled back on, `signal-progress-dark-390` deterministically shows the reused-tile state (57 edge pixels one shade off), and the Dark Tempo specimen flips Log set’s top-right corner pixel between `rgb(54,47,74)` and `rgb(69,60,92)` from run to run ([#111](https://github.com/soodoh/openfit/issues/111)). Vitest keeps the pointer where the previous test, or the previous file in a reused page, left it, so [`visual/components/setup.ts`](../visual/components/setup.ts) unhovers before every component test. Otherwise the Dark Tempo capture rendered under the pointer the Light test left on Discard set, and the deferred hover repaint raced the screenshot. The clock is fixed at `2026-04-08T12:00:00Z` for the button and sign-in captures, without freezing timers. Vitest uses a 1280×800 viewport and sets the app theme on the document root. Playwright uses 1280×800 desktop and 390×844 touch/mobile emulation. The phone sign-in capture applies an explicit Light override and waits for the bootstrap notice and Set up OpenFit link from the real provider-status response. The desktop Register capture applies Dark and fulfills the provider-status request with a fixed closed-registration payload.
- The runners wait for `document.fonts.ready` (self-hosted Plus Jakarta Sans); the Tempo specimen and app captures also decode `/logo.svg`. The containers run without external networking after installing dependencies. Native screenshot matchers wait for a stable frame and disable animation for capture; neither runner changes the behavioral projects or hides content with masks.
- The component renders the real `Button` with static text, tabs to it, and restores theme and clock state. The app builds and runs the production bundle against a new migrated SQLite file in a disposable container, with empty browser storage except for the Light override, no users and no external providers. The shell capture registers its own temporary user, stores the explicit theme, creates an unfinished workout, and cleans up the fixture user with cascading deletes. It never seeds or signs in to the behavioral account. The container and database are removed when the command exits.

## Failure evidence

CI uploads `visual-components-failure` and `visual-app-failure` separately from the committed references. Locally, find the latest run in `apps/openfit/visual-results/{components,app}/`. On a mismatch:

- Vitest: open `components/index.html` for the reference/actual/diff comparison, or inspect the PNG attachments directly.
- Playwright: open the `*-expected.png`, `*-actual.png` and `*-diff.png` in the failed project's output directory. The same directory contains the Playwright trace.

To reproduce the pilot's negative checks, temporarily change the Dark `--destructive` token or the Light `--primary` token in [`src/styles/globals.css`](../src/styles/globals.css) and run `components` or `app` respectively **without** `--update`. Copy any evidence you want to keep out of `visual-results/` before rerunning; the next run replaces it. Restore the CSS, then temporarily move one expected PNG from each suite out of the checkout and run again. Both should fail without writing the missing reference. Restore the PNGs and run both suites twice to check repeatability.

In the pilot, the color changes produced reference/actual/diff evidence in Vitest and in both Playwright projects. With the component reference and desktop reference removed, both commands exited 1 and the missing paths were still absent inside their runner containers. The restored references then matched in two clean runs of each suite.
