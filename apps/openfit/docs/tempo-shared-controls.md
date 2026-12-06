# Tempo shared controls and Quiet feedback

[#81](https://github.com/soodoh/openfit/issues/81) implements the shared [primitive contract](https://github.com/soodoh/openfit/issues/66#issuecomment-7447484246) and [Quiet](https://github.com/soodoh/openfit/issues/76#issuecomment-7448054110) decisions. It does not change workout logging or rest-timer behavior, routes, permissions, or data contracts. The existing Finish review now displays a failed save beside its existing retry action.

## What to verify

| Seam                | Coverage                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dialog and sheet    | The same short task opens centered on desktop and at the bottom on a phone. Longer tasks fill the available height on a phone. Keyboard focus wraps, returns to the opener (or a fallback if it disappears), and is not delayed by the backdrop fade. Clean Escape/backdrop close; dirty Escape/backdrop retain the draft until explicit cancellation. The scrollable routine tabs keep their own touch area next to Close.                                     |
| Touch controls      | At 320px, measure button edges, month controls and the seven non-overlapping calendar cells; verify arrow-key date navigation. At 1024px with touch enabled, measure menu items and tabs instead of assuming desktop density from width. Precise-pointer compact buttons remain 36px.                                                                                                                                                                           |
| Profile → Equipment | With the seeded test account, open the named sheet, correct linked name and equipment validation, search for a missing item, then add Barbell without a second overlay. Escape and backdrop preserve the draft; Cancel restores the Add Gym button and closing the sheet returns to Account. An intercepted 503 distinguishes loading and failure from no matches, preserves focus on the name field, and offers inline Retry. The test does not persist a gym. |
| Finish Workout      | An isolated workout returns a test-only 503 on Finish. The review keeps notes and keyboard focus, with an inline error in view. Press Finish again to save and return to Logs.                                                                                                                                                                                                                                                                                  |
| Quiet notices       | Verify one polite announcement, no focus jump, pause on hover or focus, and explicit dismissal. The mobile overlay test uses the OS reduced-motion preference and checks that the sheet does not animate.                                                                                                                                                                                                                                                       |

Shared styling also applies to the existing routine and day editors, exercise and workout details, workout edit and finish forms, admin editors, and the navigation drawer. Brief menus and date pickers still anchor to their controls. This slice does not replace any of those flows.

## Visual evidence

- **New references:** [Rename gym specimen](../visual/components/__screenshots__/shared-controls.visual.tsx/) in Light and Dark, at 1280px (centered dialog) and 390px (short sheet). Each includes a keyboard-focused save control and an invalid field with linked inline feedback. The browser test also checks rendered text, field-boundary and focus-outline contrast.
- **Changed reference:** Mobile [sign-in](../e2e/visual/__screenshots__/chromium-phone-390/signin.spec.ts/signin-first-user-light.png) uses 44px touch controls, increasing the height of the form. [Previous reference](https://github.com/soodoh/openfit/blob/f705be375bc4ba73af547a5574d566ef6c672388/apps/openfit/e2e/visual/__screenshots__/chromium-phone-390/signin.spec.ts/signin-first-user-light.png). The desktop layout is unchanged. Its reference incorporates a single antialiased edge pixel from two matching [native CI captures](https://github.com/soodoh/openfit/actions/runs/47627352167). To reproduce the phone old/new/diff artifacts, compare against that previous phone PNG and use the failure output path in the [visual guide](visual-testing.md); do not update in CI.
- **Changed reference:** The [Dark destructive button with keyboard focus](../visual/components/__screenshots__/button.visual.tsx/button-destructive-keyboard-focus-dark-chromium-linux.png) uses the shared focus outline, which sets its color before focus so it doesn't transition from another color. [Native Linux/amd64 CI](https://github.com/soodoh/openfit/actions/runs/47627168936) produced the reviewed capture and old/new/diff evidence: 59 antialiased edge pixels differed from the previous reference. No tolerance changed.
- The four new references and the phone sign-in change were initially captured in the pinned Linux/amd64 image on an ARM host. Native CI matched those five captures without changes. Local emulation can still differ on rounded edges; the existing Dark foundations mismatch also reproduces on the original commit.

## Checks

From the repo root:

```sh
bun run lint
bun run test:run
apps/openfit/scripts/visual-test.sh components
apps/openfit/scripts/visual-test.sh app
```

From `apps/openfit/`, with a disposable, migrated and seeded SQLite database and the E2E auth environment configured as in [PR CI](../../../.github/workflows/ci.yml):

```sh
bun run test:e2e:pr --workers=1
bun run test:e2e --project=mobile-safari --workers=1 shared-controls.spec.ts
bun run test:e2e --project=mobile-safari --workers=1 create-session.spec.ts --grep 'failed Finish recovery'
```

WebKit emulation covers the 320px form and a wider touch viewport, not the real iOS keyboard or hardware safe areas. On a physical iPhone, also open the gym editor and Finish review with the keyboard displayed, and check that the active field, submit and Cancel are reachable in portrait and landscape. On a touch laptop or tablet, verify the same target sizes with the touch and mouse inputs both enabled.
