# Tempo signed-in shell evidence

[#82](https://github.com/soodoh/openfit/issues/82) implements the [approved shell](https://github.com/soodoh/openfit/issues/63#issuecomment-7447386552) and [handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). The mobile tabs stay visible during logging for this slice: the existing Rest/Finish bar sits above them. [#83](https://github.com/soodoh/openfit/issues/83) owns hiding the tabs and introducing the origin-aware Back action when the new dock ships.

## Appearance

- **New baselines:** `shell-resume-{light,dark}.png` in the [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/shell.spec.ts/) and [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/shell.spec.ts/) projects. The real Exercises route has a deterministic empty catalog and an unfinished workout from the existing sessions API. The visual test registers an isolated user, stores its palette, fixes the browser clock and waits for the fonts and active destination. The fixture user and its workout are removed after the capture. Navigation and Resume labels are also checked against their rendered backgrounds (4.5:1 or better).
- **Guest Login flow:** the old [390px](https://github.com/soodoh/openfit/blob/17c702f3a49304b6c69a5d85b4878e424a36cec6/apps/openfit/e2e/visual/__screenshots__/chromium-phone-390/signin.spec.ts/signin-first-user-light.png) and [1280px](https://github.com/soodoh/openfit/blob/17c702f3a49304b6c69a5d85b4878e424a36cec6/apps/openfit/e2e/visual/__screenshots__/chromium-desktop-1280/signin.spec.ts/signin-first-user-light.png) references are replaced by the corresponding `signin-first-user-light.png` files under [the baseline tree](../e2e/visual/__screenshots__/). The reviewed diffs are confined to the header: Browse exercises replaces the drawer or desktop destination links. The form is unchanged. To reproduce the old/actual/diff triplets, temporarily restore just the two previous PNGs and run `apps/openfit/scripts/visual-test.sh app signin.spec.ts` without `--update`.

## Behavior and commands

- `shell.spec.ts`: all four routes, current-page state, a scroll check at 320px and 1280px, 44px phone tab targets, administrator vs. regular Account, Profile dismissal and focus return, persisted Light and Dark opposite the OS preference, live System transitions, and guest Exercises after signing out. The regular user is unique to the test's disposable E2E database.
- `create-session.spec.ts`: log a set, leave for Exercises, reload and Resume at 320px; verify the same workout ID and logged set. Reach the existing Finish bar, and open Finish review from the in-flow End Session button at the bottom while a set-deleted notification is still visible. There is no Resume on the logging screen or after Finish. The seeded admin's temporary workouts are cleaned up by the tests.

```sh
bun run lint
bun run test:run
apps/openfit/scripts/e2e-pr.sh --verify-shutdown
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-local -- --project=mobile-safari shell.spec.ts shared-controls.spec.ts create-session.spec.ts
apps/openfit/scripts/visual-test.sh components
apps/openfit/scripts/visual-test.sh app --repeat 2
```

Local results: lint passed; Vitest passed 1,334 tests; PR E2E passed 94 with five existing fixture-dependent skips and two clean shutdowns; all 33 targeted Chromium/WebKit checks passed; app screenshots matched on repeat. Typechecking reports identical diagnostics on the base commit and this slice. The component suite matched six of seven references; the Dark foundations specimen showed the [previously documented](tempo-shared-controls.md#visual-evidence) one-pixel difference under ARM emulation. No component reference or tolerance was changed.

Mobile WebKit emulation exercises layout, touch targets and overlays. It does not establish physical iOS safe-area, home-indicator or software-keyboard behavior; on a physical iPhone, check the tabs and Rest/Finish in portrait and landscape, dismiss a notification near the side inset, and check the Login and Profile inputs with the keyboard open. The committed shell and Login PNGs were generated in the pinned Linux/amd64 visual image under local ARM emulation and matched on repeat there; compare on native Linux/amd64 in CI.
