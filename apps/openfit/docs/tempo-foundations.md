# Tempo foundations and Spotter (#80)

Approved references: [Tempo direction](https://github.com/soodoh/openfit/issues/62#issuecomment-7446033876), [tokens and type](https://github.com/soodoh/openfit/issues/64#issuecomment-7447335689), [font delivery](https://github.com/soodoh/openfit/issues/61#issuecomment-7444242685), [Spotter](https://github.com/soodoh/openfit/issues/65#issuecomment-7447358363), and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633).

## Evidence

| Case                                                   | What to review                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tempo-foundations-light` and `tempo-foundations-dark` | **New baselines** in [Vitest browser mode](../visual/components/__screenshots__/tempo.visual.tsx/). The specimens show Spotter, the type scale, state tints, raised and inset surfaces, numeric readouts, and an actual keyboard-focused input. The test checks rendered text at 4.5:1 and identifying outlines, the mark, focus, action fills and the progress indicator at 3:1, including action hover. It verifies equal-width lining tabular digits in the rendered font. |
| `button-destructive-keyboard-focus-dark`               | **Changed baseline**: the destructive action now has its approved fill/label, type, control radius and keyboard outline.                                                                                                                                                                                                                                                                                                                                                      |
| `signin-first-user-light` at 390 and 1280              | **Changed baselines**: the header and form use the same readable horizontal lockup, on the Light shell and canvas. The real first-user bootstrap state and route remain unchanged.                                                                                                                                                                                                                                                                                            |
| `tempo.spec.ts`                                        | Production browser checks with no screenshot duplication: explicit Light and Dark against the opposite OS scheme, persisted theme on reload, live System changes, registration lockups, local font preload without missing assets, and manifest, icon dimensions, and served license.                                                                                                                                                                                         |

For the changed baselines, the previous references are in Git history. Run the compare commands with those references and the new code to reproduce old/actual/diff PNGs as described in [the visual guide](visual-testing.md). Do not copy diagnostic PNGs into the reference directories.

```sh
bun run lint
bun run test:run
# Run against a disposable, migrated and seeded E2E app using the CI environment.
bun run test:e2e:pr
apps/openfit/scripts/visual-test.sh components
apps/openfit/scripts/visual-test.sh app
```

Local results: lint passed; Vitest passed 1,339 tests; Chromium PR E2E passed 82 with 5 existing conditional skips; mobile WebKit passed auth setup plus three new-workout dialog open/close checks. The pinned visual suites matched 3 component cases and passed all 6 app checks. `cd apps/openfit && bun run tsc --noEmit --incremental false` remains blocked by existing diagnostics; comparing against the starting commit found no new ones.

The shared tokens also affect screens awaiting their own slices. Keep the existing menu, workout, Dashboard, Logs, Routines and Exercises interactions; the PR E2E suite covers those flows. Check text and edge contrast on the new neutral surfaces, and watch for changed text widths in dense lists and workout controls. The header can wrap at narrow widths with an active workout. The chart-series palette is unchanged and is reviewed separately in Signal. The specimen audit is not a whole-app conformance claim.

## Shipped assets and device checklist

Plus Jakarta Sans Variable comes from the pinned Fontsource package, with the original copyright and [SIL Open Font License 1.1](../public/licenses/plus-jakarta-sans-OFL.txt) shipped as a public asset in the production build and Docker image. The Latin normal face is preloaded from the app origin; the other subsets are only requested when needed.

`public/logo.svg` is the Spotter geometry source. After editing it, run `cd apps/openfit && bun scripts/generate-spotter-icons.ts` with the pinned Playwright Chromium installed. The opaque 512px maskable image's non-tile pixels were measured within 159px of center (the safe-zone radius is 204.8px). All installed artwork is mode-independent. There is no custom OS launch image; the manifest's Light shell (`#FFFFFF`) and canvas (`#F4F1FA`) are the fixed fallback. Browser chrome follows the shell after hydration where `theme-color` is supported.

**Still to verify on physical devices** (browser automation covers the DOM and files, not native chrome or install UX). Use HTTPS and a fresh install to avoid cached artwork:

- Android / Chrome: install OpenFit, inspect its launcher crop with the device's mask, then force-stop and cold-launch with explicit Dark saved. Confirm the glyph is intact, cold-launch artwork is fixed, and the running app resolves to Dark. Switch to System and change the OS appearance live.
- iOS / Safari: Add to Home Screen, check the touch icon and launch from a terminated state. Verify the supported browser chrome in Light and Dark and note any standalone OS treatment separately from the manifest fallback.
- Desktop / Chromium: check the 16px tab favicon and installed app icon if supported, then quit and relaunch with the opposite OS setting to the saved app preference. Record platform/browser versions and any differences in launch behavior.
