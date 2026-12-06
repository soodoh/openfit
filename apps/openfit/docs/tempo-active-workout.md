# Tempo Active workout evidence

Implements [#83](https://github.com/soodoh/openfit/issues/83), following the approved [open cards and ledger](https://github.com/soodoh/openfit/issues/67#issuecomment-7447859165), [Quiet behavior](https://github.com/soodoh/openfit/issues/76#issuecomment-7448054110), and [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). No rollout switch, route, API contract, or database migration changed.

## New baselines

The [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/workout.spec.ts/) and [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/workout.spec.ts/) projects each capture Light and Dark with the same real workout: alternating superset rounds, previous performance from a finished workout, a timed Next row, logged sets, and the dock. The phone also captures the Dark Finish review with one unlogged set and separate lb/kg totals. These are new references; there are no prior Active workout snapshot assertions to replace. The fixture uses a temporary signed-in user, local assets, a fixed clock, and the disposable visual database. It removes the user, workouts, and lookup rows it creates.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2
apps/openfit/scripts/visual-test.sh components
# To intentionally refresh only the workout references:
apps/openfit/scripts/visual-test.sh app --update workout.spec.ts
```

## Behavior and commands

- The existing 320px WebKit regression passed before the dock was changed. The rewritten journey creates a workout through the UI, logs an explicit zero after testing invalid, pending/duplicate, and failed saves, starts rest without opening a modal, leaves, reloads, and resumes the same workout. It verifies both Back destinations, focus/scroll stability, unmarking, timed-set expiry without completion, and the Finish hit target while the set-deleted notification is still visible. It then keeps logging and finishes to Logs.
- The same journey uses keyboard actions for the group tools and reorder, verifies a partial bulk edit retains other fields on logged/unlogged rows, and opens the calculator via touch on a touch project. It checks that calculating plates leaves the workout unchanged. The Finish retry case exercises inline recovery and keeps notes and focus after the failed save. Component cases also cover timer adjustments, pause and reload, mute, skip vs. done, one expiry announcement, and no replay when reopening the rest panel.
- Weight and reps/time typed into a logging row are drafts until **Log** or **Complete** succeeds. These drafts are not workout history; Back leaves saved sets and the rest countdown intact.

```sh
bun run lint
bun run test:run
apps/openfit/scripts/e2e-pr.sh
apps/openfit/scripts/e2e-pr.sh -- --project=mobile-safari create-session.spec.ts shared-controls.spec.ts shell.spec.ts
```

## Physical iPhone check pending

Mobile WebKit emulation is not a real-device result. Follow the [shell device checklist](tempo-signed-in-shell.md#behavior-and-commands): on a physical iPhone, check the last set and Rest/Finish against the home indicator in portrait and landscape, dismiss a notification near the side inset, and check the Login and Profile fields with the software keyboard open. Record the device model, iOS version, and results before treating this check as passed.
