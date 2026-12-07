# Tempo Routines evidence

Implements [#88](https://github.com/soodoh/openfit/issues/88), following the approved [Quick start and Split workspace](https://github.com/soodoh/openfit/issues/70#issuecomment-7449941770) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). No rollout switch, route, permission, API contract or database migration changed.

## What changed

- **Library:** search and New routine stay above stacked routine panels. Each panel shows the name, description and day count, then every named day with its schedule (or Unscheduled) and a Start labeled with that day (`Start Lower body`). Start creates a workout from exactly that day through the existing `templateId` contract and opens it. During a workout, each Start is disabled and described by “A workout is in progress. Finish it or resume it before starting another day.” The page no longer shows its own Resume card; the shell's Resume workout remains. A failed start shows a toast and re-enables Start.
- **Builder:** Build routine (or Set up routine for a routine with no days) opens a centered dialog with a day rail beside a single-day workspace from 768px, and a near-full-height sheet with the day list below that. Choosing a day on a phone replaces the list with the day and focuses the persistent **All days** return, which restores the list and focuses that day. Visited days stay mounted, so expanded groups survive a switch, and each day's workspace scroll is restored. Add day sits with the list; Add exercise stays above the groups. The builder never starts a workout. It opens on Close and returns focus to its trigger; after Delete routine, focus moves to the Routines heading.
- **Edit in place:** routine name, description and day name are labeled fields that apply on blur; Enter applies names and Ctrl/Cmd+Enter applies the description. Escape reverts uncommitted text without closing the builder (Escape on a clean field still closes it). A blank name is not applied. Weekday toggles apply as they change. A failed save keeps the typed text and reports the error; a failed weekday change reverts the toggle. Day name and schedule changes now refresh the library list.
- **Ordering and deletion:** every exercise group and set shows a grip. Dragging floats a compact preview (a group's header, not its sets) while neighbors shift; dnd-kit auto-scrolls, and reduced motion drops the shift animation. Tapping or keyboard-activating a grip opens a one-item **Move …** picker; the moved item keeps its identity and its grip keeps focus, and the move is announced. Order is scoped to the day or the set group. The routine editor no longer has the Reorder exercises switch; the active workout and Logs detail keep theirs. Each group header has a named trash button; deletion of a group, day or routine is confirmed in a dialog that names it and keeps it open with the error on failure. After a group deletion, focus moves to the group that takes its place or to Add exercise; after a day deletion, to Add day. The active workout's Tools menu deletion uses the same named confirmation.
- **Kept behavior:** replace, exercise details, superset add, bulk edit and comments remain on each group; superset titles and set numbering are unchanged. Logged workouts keep their data when a day or routine is deleted (`templateId` is set to null).

## Visual baselines

New references, with no earlier Routines assertions to replace:

- [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/routines.spec.ts/) `routines-day-editor-light.png`: the Lower body day editor with All days, inline fields, weekday toggles and Add exercise above the first group.
- [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/routines.spec.ts/) `routines-split-workspace-dark.png`: day rail with the selected day, workspace scrolled to an expanded group with set grips, and a superset.

The fixture registers its own user, stores the palette, fixes the clock at `2026-04-08T12:00:00Z` and removes the user and lookups afterward. The desktop capture waits for the group's opening animation before centering set 3. CI once failed it with 25% of pixels different: `scrollIntoViewIfNeeded` ran while the animation still clipped the sets, so the scroll offset depended on timing (0, 22 or 81px across runs). The reference was not changed.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2 routines.spec.ts
# Intentionally refresh only the Routines references:
apps/openfit/scripts/visual-test.sh app --update routines.spec.ts
```

## Behavior checks

- `e2e/tests/routines/routine-builder.spec.ts` registers a lifter per test, so starting a workout can't collide with the shared account:
  - Start Lower body from the library creates a workout from that day and opens it; back on Routines, both Starts are disabled with the explanation, Resume workout is in the shell, and the builder offers no Start.
  - Inline name (Enter), description (Escape revert, then Ctrl/Cmd+Enter), day name (blur) and a weekday toggle persist after reload; Close returns focus to the renamed panel's Build routine.
  - Keyboard: Enter on a group grip, choose position 1, Move: the API order changes and the grip keeps focus. The same for a set, whose picker lists only its group's three sets.
  - Touch (Chromium, 390px with touch): a Chrome DevTools touch drag moves the first group to the end; no picker opens; All days restores the list with focus on the day.
  - Confirmed deletions: Cancel returns to the group's trash button; deleting a group focuses the next group; deleting the day focuses Add day; deleting the routine closes the builder, removes the panel and focuses the Routines heading.
- `routine-crud.spec.ts` now renames inline in the builder; `routines-list.spec.ts` and `shared-controls.spec.ts` use the panel and builder selectors (the 320px check keeps Close clear of the routine name field and opens a day from the list).
- Vitest covers the route (named-day start, active guard description, failed start, focus after deletion), the builder (rail, phone list and All days, scroll and expanded state across switches, inline commit/revert rules, refreshed names, failed saves, add day, named deletions), ordering through the real `WorkoutList` (group and set pickers, focus, scoped options, named deletion focus, mouse drags), the confirmation dialog and the title and load labels.

```sh
bun run lint
bun run test:coverage
apps/openfit/scripts/e2e-pr.sh --port 3113
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-local --port 3113 -- --project=mobile-safari --retries=0 routines/ shared-controls.spec.ts
apps/openfit/scripts/visual-test.sh app --repeat 2
apps/openfit/scripts/visual-test.sh components
```

Local results, after merging the integration branch with Signal, Login, Profile and Admin:

- Lint and typecheck passed.
- Vitest passed 1,332 tests; `test:coverage` met all thresholds (branches 90.47%).
- PR E2E passed 104 cases with four existing skips (three fixture-dependent Dashboard and Active workout checks and the Admin touch check, which runs only on touch projects).
- Mobile WebKit passed 24 of 25 Routines and shared-controls cases; the Chromium-only touch drag was skipped by design. The first WebKit run caught dialogs that lost their return focus because WebKit doesn't focus clicked buttons; the openers now focus themselves.
- The app visual suite matched every reference on two repeats (36 captures), including the two new Routines references.
- The component suite matched 10 of 11 references. The Dark foundations specimen showed the [previously documented](tempo-shared-controls.md#visual-evidence) one-pixel ARM-emulation difference, as in the Logs, Login, Profile and Signal slices; this slice changes no token, style or primitive in that specimen.

## Limits

- After a drop, dnd-kit swallows clicks for 50ms, or longer on a busy main thread. The touch-drag test waits for the drop animation before tapping All days. In CI, the tap that followed the drop too quickly was lost.
- The touch drag is dispatched through the Chromium DevTools protocol, so it doesn't run in mobile WebKit; WebKit covers the tap-and-picker path instead. On a physical phone, drag a group and a set, and check that the page doesn't scroll under the grip and that auto-scroll reaches the last group.
- The references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye. Compare them on native Linux/amd64 in CI.
- The builder header (name, description, All days, Delete routine) takes about 260px on a 390×844 phone, so the day's first exercise group starts below the fold. It follows the approved always-visible fields.
