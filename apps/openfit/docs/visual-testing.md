# Visual regression testing

The [visual pilot (#79)](https://github.com/soodoh/openfit/issues/79) introduced these compare-only suites. They supplement, not replace, the existing unit and behavioral Playwright checks. See [Tempo foundations evidence](tempo-foundations.md) for #80, [Tempo shared controls evidence](tempo-shared-controls.md) for #81, [Tempo signed-in shell evidence](tempo-signed-in-shell.md) for #82, [Tempo Active workout evidence](tempo-active-workout.md) for #83, [Tempo Logs evidence](tempo-logs.md) for #84, [Tempo Signal charts evidence](tempo-signal-charts.md) for #85, [Tempo Login evidence](tempo-login.md) for #87, [Tempo Profile evidence](tempo-profile.md) for #90, [Tempo Admin evidence](tempo-admin.md) for #91, and [Tempo Dashboard evidence](tempo-dashboard.md) for #86.

| Suite                              | Capture                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | References                                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Vitest browser mode (`components`) | Dark destructive button with keyboard focus, cropped with padding so the focus ring is visible                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | [`visual/components/__screenshots__/`](../visual/components/__screenshots__/)                                                       |
| Vitest browser mode (`components`) | Light and Dark Tempo specimens with Spotter, numeric readouts and a keyboard-focused field                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | [`visual/components/__screenshots__/`](../visual/components/__screenshots__/)                                                       |
| Vitest browser mode (`components`) | Light and Dark focused dialog and phone sheet, with a labeled field and inline error                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | [`visual/components/__screenshots__/shared-controls.visual.tsx/`](../visual/components/__screenshots__/shared-controls.visual.tsx/) |
| Vitest browser mode (`components`) | Light desktop and Dark phone Progress & Analytics (weekly volume with a true zero, muscle balance, PR row), Light phone and Dark desktop exercise history (missing estimate, PR)                                                                                                                                                                                                                                                                                                                                                                                                                                        | [`visual/components/__screenshots__/signal.visual.tsx/`](../visual/components/__screenshots__/signal.visual.tsx/)                   |
| Playwright (`app`)                 | Light phone `/signin` at first-user bootstrap, Dark desktop `/register` with email registration disabled and named providers, Light/Dark signed-in `/exercises` with Resume workout, Light/Dark Active workout with a phone Finish review, a Light phone Logs busy day, Dark desktop workout detail and edit, a Light phone Profile sheet with a Settings draft, Dark desktop Profile Equipment and Data sections, a Light desktop Admin ledger, Dark phone Admin touch rows, the guest landing (Light phone, Dark desktop) and the signed-in Dashboard launch area (Light phone, Dark desktop with progress alongside) | [`e2e/visual/__screenshots__/`](../e2e/visual/__screenshots__/)                                                                     |

## Compare or update

Run from the repository root with Docker. Use native Linux/amd64 when generating references, as in CI. Docker’s Linux/amd64 emulation on ARM can differ by an antialiased pixel even with the same image and Chromium build; reproduce such mismatches on native Linux/amd64 before updating a reference. The first run downloads the image and installs locked dependencies.

```sh
# Compare only; a mismatch or missing reference is an error.
apps/openfit/scripts/visual-test.sh components
apps/openfit/scripts/visual-test.sh app

# Reproduce an app flake in one build; compare only.
apps/openfit/scripts/visual-test.sh app --repeat 6 signin.spec.ts

# Explicit local generation/update, limited to a named test file.
apps/openfit/scripts/visual-test.sh components --update button.visual.tsx
apps/openfit/scripts/visual-test.sh components --update tempo.visual.tsx
apps/openfit/scripts/visual-test.sh components --update shared-controls.visual.tsx
apps/openfit/scripts/visual-test.sh components --update signal.visual.tsx
apps/openfit/scripts/visual-test.sh app --update signin.spec.ts
apps/openfit/scripts/visual-test.sh app --update shell.spec.ts
apps/openfit/scripts/visual-test.sh app --update workout.spec.ts
apps/openfit/scripts/visual-test.sh app --update logs.spec.ts
apps/openfit/scripts/visual-test.sh app --update profile.spec.ts
apps/openfit/scripts/visual-test.sh app --update admin.spec.ts
apps/openfit/scripts/visual-test.sh app --update home.spec.ts
```

`--repeat` runs each selected app test at each viewport in one build. If actual captures at the same viewport differ from one another, stabilize the capture before refreshing references.

Playwright updates the named app case for both widths. Inspect each candidate against the intended UI, review the Git diff, then rerun the compare commands. Commit only the affected reviewed PNGs with the change; never commit the failure output. Do not copy or regenerate historical screenshots under `src/**/__screenshots__/` or `.vitest-attachments/`; retire them separately.

`Visual CI` runs `Visual / components` and `Visual / app` for PRs targeting `main`, without a path filter. It passes no update flag and keeps existing behavior workflows unchanged. The wrapper rejects `--update` in CI and does not export references in compare mode. Both checks are required by `main`’s ruleset.

## Capture inputs

- [`Dockerfile.visual`](../scripts/Dockerfile.visual) pins the Linux/amd64 Ubuntu 24.04 (Noble) Playwright image by digest, including its system fonts and Playwright 1.65.2's bundled Chromium 159.0.8154.6 (revision 1255), plus Bun 1.4.5. Keep the image and Playwright version in `bun.lock` in sync. Changes to the image or fonts need explicit reference review.
- Both runners use headless Chromium, `en-US`, `UTC` and DPR 1. The app runner disables GPU compositing and partial rasterization. Painting whole tiles avoids rounded-edge differences when Chromium reuses tiles after the provider-status response changes the page layout. The clock is fixed at `2026-04-08T12:00:00Z` for the button and sign-in captures, without freezing timers. Vitest uses a 1280×800 viewport and sets the app theme on the document root. Playwright uses 1280×800 desktop and 390×844 touch/mobile emulation. The phone sign-in capture applies an explicit Light override and waits for the bootstrap notice and Set up OpenFit link from the real provider-status response. The desktop Register capture applies Dark and fulfills the provider-status request with a fixed closed-registration payload.
- The runners wait for `document.fonts.ready` (self-hosted Plus Jakarta Sans); the Tempo specimen and app captures also decode `/logo.svg`. The containers run without external networking after installing dependencies. Native screenshot matchers wait for a stable frame and disable animation for capture; neither runner changes the behavioral projects or hides content with masks.
- The component renders the real `Button` with static text, tabs to it, and restores theme and clock state. The app builds and runs the production bundle against a new migrated SQLite file in a disposable container, with empty browser storage except for the Light override, no users and no external providers. The shell capture registers its own temporary user, stores the explicit theme, creates an unfinished workout, and cleans up the fixture user with cascading deletes. It never seeds or signs in to the behavioral account. The container and database are removed when the command exits.

## Failure evidence

CI uploads `visual-components-failure` and `visual-app-failure` separately from the committed references. Locally, find the latest run in `apps/openfit/visual-results/{components,app}/`. On a mismatch:

- Vitest: open `components/index.html` for the reference/actual/diff comparison, or inspect the PNG attachments directly.
- Playwright: open the `*-expected.png`, `*-actual.png` and `*-diff.png` in the failed project's output directory. The same directory contains the Playwright trace.

To reproduce the pilot's negative checks, temporarily change the Dark `--destructive` token or the Light `--primary` token in [`src/styles/globals.css`](../src/styles/globals.css) and run `components` or `app` respectively **without** `--update`. Copy any evidence you want to keep out of `visual-results/` before rerunning; the next run replaces it. Restore the CSS, then temporarily move one expected PNG from each suite out of the checkout and run again. Both should fail without writing the missing reference. Restore the PNGs and run both suites twice to check repeatability.

In the pilot, the color changes produced reference/actual/diff evidence in Vitest and in both Playwright projects. With the component reference and desktop reference removed, both commands exited 1 and the missing paths were still absent inside their runner containers. The restored references then matched in two clean runs of each suite.
