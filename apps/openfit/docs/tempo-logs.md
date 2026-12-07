# Tempo Logs evidence

Implements [#84](https://github.com/soodoh/openfit/issues/84), following the approved [Day rail and Edit workout](https://github.com/soodoh/openfit/issues/72#issuecomment-7450491259) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). No rollout switch, route, permission, API contract or database migration changed.

## What changed

- **Calendar:** the month grid shows each date and, when nonzero, the exact count of workouts matching the search and rating filters. Today has an outlined marker; the selected date is filled. Both cues appear when they coincide. Every date is one target. Arrow keys, Home and End move between dates; Enter or Space selects. Changing month selects its first day, or today when returning to the current month. Today returns to and selects the current date.
- **Selected day:** the panel lists every matching workout in start-time order, without a cap or overflow popover. It sits below the grid on phones and beside it at 1024px and wider. Each row shows the full name, start time, duration when finished, and rating or Unrated. The panel distinguishes “No workouts logged on this day” from “No workouts match your filters on this day” (with Clear filters), and keeps Add workout on empty days.
- **Shared detail:** the day panel, List and Dashboard recent activity open `WorkoutDetailDialog`, a centered dialog on desktop and a near-full-height sheet below 640px. One **Edit workout** action replaces the detail content with a form for name, start and end date/time, rating and notes. Save or Cancel returns to the same detail with focus on Edit workout. Field errors are inline and focus the first invalid field. A dirty draft survives Escape and backdrop presses until Cancel or Cancel edits. **Delete workout** asks for confirmation in the same dialog; Cancel returns to the detail. The per-field popovers, the old detail modal and the `+N more` popover are removed. Active-workout detail keeps Continue Workout and live set logging with rest.
- **Browsing context:** closing detail keeps the month, selected day, view and filters. Focus returns to the summary that opened it. If an edit or deletion moved the workout off the selected day or out of the filters, focus moves to the selected-day heading (or the List heading). Session edits and deletions now wait until visible Logs calendar and List results have refreshed, so counts are current when the dialog closes.
- **API limits kept:** the sessions API cannot clear a rating or an end time, so the form offers Unrated only while a workout is unrated and requires an end once one is saved. The calendar’s date-range response has no notes, so calendar search still matches names only; List searches names and notes.

## Visual baselines

New references, with no earlier Logs assertions to replace:

- [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/logs.spec.ts/) `logs-busy-day-light.png`: full page with four workouts on the selected Today, other logged days and an adjacent-month workout.
- [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/logs.spec.ts/) `logs-detail-dark.png` and `logs-edit-dark.png`: detail with logged sets and notes, then the Edit workout form with the name field focused.

The fixture registers its own user, stores the palette, fixes the clock at `2026-04-08T12:00:00Z` and removes the user, workouts and lookups afterward.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2 logs.spec.ts
# Intentionally refresh only the Logs references:
apps/openfit/scripts/visual-test.sh app --update logs.spec.ts
```

## Behavior checks

- `e2e/tests/logs/calendar.spec.ts` logs fixture workouts in a month unique to the test and project, runs in UTC with a fixed clock and removes its workouts.
  - At 320px: all four busy-day workouts in order and no overflow control; seven non-overlapping day targets of at least 44px without horizontal scrolling; 44px month controls; arrow and Enter navigation; unlogged vs. filtered empty days.
  - Desktop: dirty Escape keeps the draft, and Cancel and Save return to the same detail. List opens the same detail. Moving a workout to another day keeps the month, day and search, focuses the day panel and updates both counts. Deletion is confirmed separately and leaves focus on the day.
  - Next month and Today selection; Add workout on an empty day opens the existing New Session form at 9:00 AM that day.
- `e2e/tests/dashboard/dashboard.spec.ts` smokes the Dashboard caller: open a recent workout, open and leave Edit workout, close and return focus to the card. The existing “empty state or recent sessions” check now asserts either outcome instead of passing conditionally.
- `create-session.spec.ts` still covers the Logs-origin workout logged from the active detail with rest running.
- Vitest covers the pure helpers (`src/lib/workout-logs.ts`), the route (busy day, empty vs. filtered, keyboard, month rules, detail parity, Save/Cancel focus, moved workout), the dialog (validation, end-time rules, Unrated, dirty Escape, failed save, delete confirmation and failure) and the refresh-before-resolve mutation contract.

```sh
bun run lint
bun run test:run
apps/openfit/scripts/e2e-pr.sh
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-local -- --project=chromium --project=mobile-safari --retries=0 logs/calendar.spec.ts dashboard/dashboard.spec.ts
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-local -- --project=mobile-safari --retries=0 create-session.spec.ts shared-controls.spec.ts shell.spec.ts
apps/openfit/scripts/visual-test.sh app --repeat 2
apps/openfit/scripts/visual-test.sh components
```

Local results:

- Lint and typecheck passed.
- Vitest passed 1,325 tests (`test:coverage` met all thresholds).
- PR E2E passed 89 cases with four existing fixture-dependent skips.
- Logs and Dashboard passed in Chromium and mobile WebKit, and the targeted mobile WebKit run of `create-session`, `shared-controls` and `shell` passed 18 of 18.
- The app visual suite matched every reference on two repeats.
- The component suite matched six of seven references. The Dark foundations specimen showed the [previously documented](tempo-shared-controls.md#visual-evidence) ARM-emulation difference; this slice changes no component, token or style.

The PR E2E count is lower than in earlier slices because 11 conditional calendar checks became the three deterministic Logs journeys above. The new references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye. Compare them on native Linux/amd64 in CI.

Mobile WebKit emulation covers the 320px layout, overlays and focus return, not a physical device. On a physical iPhone, open a busy day, edit a workout with the software keyboard open, and check that Save, Cancel and Close stay reachable in portrait and landscape.
