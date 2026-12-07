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

**Deletion confirmations.** Two shared shapes replace five copies from the redesign slices. `ui/ConfirmDeletion.tsx` is a standalone `alertdialog`. Admin's `DeleteRecordDialog` (Exercises and lookup ledgers) and Routines' group, day and routine deletions use it, along with the active workout's Tools-menu `DeleteSetGroupModal`. `ui/DeletionPanel.tsx` replaces the content of an already open dialog. The exercise detail (`DeleteExerciseConfirmation`), Profile → Equipment (`DeleteGymConfirmation`; the last-gym guard keeps its own markup) and `WorkoutDetailDialog` use it. Both start on Cancel and show **Deleting…** on a focusable, `aria-disabled` delete button. While a deletion is pending, Cancel is disabled and its host ignores Close, Escape and backdrop presses. A failure keeps the target in view with an inline error. Changed defaults: Admin's confirmation is now an `alertdialog` like Routines'; Routines' confirmations now start on Cancel and hold Cancel while pending; the three panels' hosts ignore dismissal while pending. App-level evidence: the deletions in `admin.spec.ts`, `routine-builder.spec.ts`, `exercises-list.spec.ts`, `profile.spec.ts` and `logs/calendar.spec.ts`. Unit tests cover the pending behavior through each host (`ConfirmDeletion.test.tsx`, `DeletionPanel.test.tsx`, `ExerciseDetailModal.test.tsx`, `ProfileModal.test.tsx` and `WorkoutDetailDialog.test.tsx`).

Shared styling also applies to the existing routine and day editors, exercise and workout details, workout edit and finish forms, admin editors, and the navigation drawer. Brief menus and date pickers still anchor to their controls. This slice does not replace any of those flows.

## Visual evidence

- **New references:** [Rename gym specimen](../visual/components/__screenshots__/shared-controls.visual.tsx/) in Light and Dark, at 1280px (centered dialog) and 390px (short sheet). Each includes a keyboard-focused save control and an invalid field with linked inline feedback. The browser test also checks rendered text, field-boundary and focus-outline contrast.
- **Changed references:** Mobile [sign-in](../e2e/visual/__screenshots__/chromium-phone-390/signin.spec.ts/signin-first-user-light.png) uses 44px touch controls, increasing the height of the form. The desktop layout is unchanged. After disabling partial rasterization, 12 captures at each width on the local pinned runner were byte-identical to the corresponding [native Linux/amd64 CI capture](https://github.com/soodoh/openfit/actions/runs/47691837425). CI’s expected/actual/diff artifacts show 5 desktop and 6 phone edge pixels against the immediately preceding references. No layout, mask, or tolerance changed in the rasterization fix.
- **Changed reference:** The [Dark destructive button with keyboard focus](../visual/components/__screenshots__/button.visual.tsx/button-destructive-keyboard-focus-dark-chromium-linux.png) uses the shared focus outline, which sets its color before focus so it doesn't transition from another color. [Native Linux/amd64 CI](https://github.com/soodoh/openfit/actions/runs/47627168936) produced the reviewed capture and old/new/diff evidence: 59 antialiased edge pixels differed from the previous reference. No tolerance changed.
- The four new component references were initially captured in the pinned Linux/amd64 image on an ARM host. Native CI matched them unchanged. Local emulation can still differ in the component suite; the existing Dark foundations mismatch also reproduces on the original commit.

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
