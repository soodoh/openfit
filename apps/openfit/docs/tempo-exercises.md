# Tempo Exercises evidence

Implements [#89](https://github.com/soodoh/openfit/issues/89), following the approved [Quick scan](https://github.com/soodoh/openfit/issues/71#issuecomment-7450411357) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). It reuses the [Signal history treatment](tempo-signal-charts.md) unchanged. No rollout switch, route, permission, API contract or database migration changed.

## What changed

- **Browse:** `/exercises` leads with a labeled search, then compact full-width rows: thumbnail, name, then primary muscle · equipment (or Bodyweight) · level, and a labeled **Custom** badge. The heading counts loaded rows as “_N_ exercises shown, more load as you scroll” while more pages remain, so it never reads as a catalog total. Infinite loading, the query arguments and the empty-library, loading and no-match states are kept, and the three states stay distinct.
- **Filters:** from 768px the existing filters (Gym for signed-in users with gyms, Equipment, Muscle, Category, Level) sit in a labeled **Filters** rail beside the results. Below 768px a **Filters** button beside search names the applied count (“Filters, 2 applied”) and opens a short sheet with a filter draft, **Clear all** (resets the draft) and **Apply filters**. Closing the sheet without applying discards the draft. Applied filters appear as removable chips (“Remove Equipment filter: Barbell”) with **Clear all**; removing a chip moves focus to the next chip or to search, and clearing never touches the search text. No matches offers **Clear search** and **Clear filters** separately.
- **Detail:** the row opens the exercise dialog on Overview. Signed-in users get a separate, labeled **History** action beside each row (not nested in the row button) that opens the same dialog directly on History. The header and the Overview/History tabs stay put while the body scrolls. It is a centered dialog on desktop and a near-full-height sheet on phones, with the shared **Close** action. Focus returns to the exact row or History control. Guests see Overview only: no tabs, History, gym filter or custom actions. History keeps its loading, error and empty states and the Signal chart.
- **Custom exercises:** signed-in users get an outlined **New exercise** action in the page header. The detail footer shows **Edit exercise** and **Delete** only on the user's own custom exercise. Create and edit share one form: name, category, level, equipment and primary muscles up front; force, mechanic, secondary muscles and instructions under **Optional details and instructions**, open on edit. Missing name, category or primary muscles show inline errors linked to their fields, and focus moves to the first. A failed save keeps the draft and explains itself inline. Save/Create and Cancel stay in the footer while the body scrolls. Escape and backdrop presses keep a dirty draft; **Cancel** or **Cancel edits** discards it. Edit and delete happen inside the exercise dialog: Save or Cancel returns to the same exercise with focus on Edit exercise. Delete asks “Delete _name_?”, says the exercise leaves the library while workouts and routines already using it keep their sets, history and records, and only the solid **Delete exercise** commits. Cancel returns focus to Delete; after deletion the dialog closes with focus on search, because the row is gone. A failed delete stays in the confirmation with an inline error.
- **Unassisted version** (added by [#482](https://github.com/soodoh/openfit/issues/482)): with the Assisted load type, the form offers an optional **Unassisted version** picker that searches shared exercises and the user's own, without assisted or archived ones. The History tab then links an assisted exercise to its unassisted version, and an unassisted one to its assisted versions, also without any history and with an **Archived** label where it applies. Following a link opens the other exercise on History in the same dialog, with focus on its name and a **Back to _name_** action. The link hides while the load types don't fit it, and returns when they do.
- **Robustness found by the journeys:** the form reports unsaved changes in the same event as the keystroke, so an Escape pressed right after typing can't discard the draft, and it builds each change on the latest draft, so two quick inputs can't overwrite each other. The dialog surfaces use `overflow: clip`, and their scroll bodies contain the visually hidden live regions, so mobile WebKit can't scroll a sheet's title and close button out of view while focusing a field.
- **Removed:** `ExerciseCard` (the route was its only caller). The detail's duplicate footer Close was removed in favor of the shared dialog Close, which also changes the exercise dialog opened from active workouts and the dashboard.

## Visual baselines

New references:

- [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/exercises.spec.ts/) `exercises-filter-sheet-light.png`: the Filters sheet with one applied filter (Equipment: Barbell) and a Muscle draft over search results for “press”.
- [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/exercises.spec.ts/) `exercises-history-dark.png`: the filter rail and rows behind the exercise dialog, opened from the row's History action, with four sessions, the Signal estimate chart and the PR.

Changed references, because the shell capture renders `/exercises`:

- `shell.spec.ts` `shell-resume-light.png` and `shell-resume-dark.png` at both widths now show the new page header, search and empty-library state (the shell chrome itself is unchanged).
- `profile.spec.ts` `profile-equipment-dark.png` and `profile-data-dark.png` (desktop) show the new page behind the unchanged Profile dialog.

The Exercises fixture registers its own (first, so administrator) user, creates lookups, five catalog exercises, one custom exercise and four logged sessions, stores the palette, fixes the clock at `2026-04-08T12:00:00Z` and removes the user, exercises and lookups afterward.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2 exercises.spec.ts
# Intentionally refresh only the Exercises references and those with /exercises behind them:
apps/openfit/scripts/visual-test.sh app --update exercises.spec.ts
apps/openfit/scripts/visual-test.sh app --update shell.spec.ts
apps/openfit/scripts/visual-test.sh app --update profile.spec.ts
```

## Behavior checks

- `e2e/tests/exercises/exercises-list.spec.ts` replaces the earlier fixed sleeps and conditional skips with journeys against the seeded catalog. Signed-in journeys register their own user.
  - Guest: loaded-rows heading, no New exercise, History or Gym filter; search plus Muscle and Equipment filters (rail or sheet by width) keep the search; the row's description; Overview without tabs or custom actions; Close returns focus to the row.
  - Filters: applied, removed (focus to the next chip) and cleared from No matches, with the search kept and the count on the phone button.
  - History: the row's History action opens History (“No workout history yet” for a new user), Overview is one tab away, Escape returns focus to History; the row opens Overview and Close returns focus to it.
  - Custom: empty submit shows the inline name error with focus; Escape keeps the dirty draft; create returns focus to New exercise; the row reads “Shoulders · Bodyweight · Beginner Custom”; Edit shows optional details, Save returns to the renamed exercise with focus on Edit exercise; named delete confirmation, Cancel back to Delete, Delete exercise to search focus and No matches.
  - Touch (390px, then 1024px with touch): the phone sheet's Apply filters / Clear all and count; New exercise, Filters, Clear search, the row button and its History action (and the rail at 1024px) are at least 44 × 44 CSS px, hit at their center and edge midpoints and don't overlap.
- Vitest browser mode with the real dialog, select and tabs primitives:
  - `src/routes/exercises.test.tsx`: rows and Custom badge, row → Overview and History → History with exact focus return, the desktop rail vs. phone sheet, draft discard, applied-filter removal focus, search preservation, loading vs. empty library vs. no match, the loaded-rows heading and next-page loading, gyms with the default marked, New exercise focus return, focus to search after deletion, and guest browsing.
  - `ExerciseDetailModal.test.tsx`: guest Overview, image fallback, direct History and lazy history loading, history error and empty states, Edit/Delete only for the user's custom exercise, in-place edit with existing values and return to the same exercise, Cancel and Cancel edits, named deletion with focus to a browse control, and failed deletion.
  - `CustomExerciseModal.test.tsx`: inline errors and first-invalid focus, the closed optional disclosure and full payload, step removal focus, clean Close, dirty Escape/backdrop protection, an Escape right after the first keystroke, two inputs before a re-render, the fixed header/footer, and failed save.

```sh
bun run lint
bun run test:coverage
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-89 --port 3117
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-89 --port 3117 -- --project=chromium --project=mobile-safari --retries=0 --repeat-each=4 exercises/exercises-list.spec.ts
apps/openfit/scripts/visual-test.sh app --repeat 2
apps/openfit/scripts/visual-test.sh components
```

The image was built from this branch and tagged `openfit:e2e-89`, so it doesn't share the default tag with other local runs.

Local results:

- Lint and typecheck passed.
- Vitest passed 1,365 tests, and `test:coverage` met all thresholds (97.04% statements, 90.64% branches).
- PR E2E passed 86 cases with four existing fixture-dependent skips (Dashboard, Routine CRUD and two Active workout cases).
- The Exercises spec passed 48 of 48 in Chromium and mobile WebKit over four repeats. Exercises, shell, Profile, shared controls, Dashboard and logout passed 75 with the two existing Dashboard skips.
- The app visual suite matched every reference on two repeats (32 passed), and the component suite matched all 11 references, including the Dark foundations specimen.

The first Exercises runs failed on the three bugs this slice fixes (see Robustness). Each has a unit test that fails without its fix.

After merging the integration branch (Routines and Admin): lint and typecheck passed; `test:coverage` passed 1,338 tests (97.12% statements, 90.69% branches); PR E2E passed 95 with the same four skips; the app visual suite matched on two repeats (40 passed) and the component suite matched all 11. One mobile WebKit Profile journey failed once when its first `goto("/")` was interrupted by a redirect to `/signin` right after registration; Profile and Exercises then passed 41 of 41 over two repeats in Chromium and mobile WebKit.

The changed shell and Profile references differ only in the `/exercises` page behind the shell chrome or the Profile dialog. The new references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye. Compare them on native Linux/amd64 in CI.

## Known limits

- Mobile WebKit emulation covers the sheet, filters, focus return and touch targets, not a physical device. On an iPhone, open Filters and New exercise with the software keyboard up and check that Apply filters, Create exercise and Cancel stay reachable above the keyboard and home indicator.
- Other dialogs that used `overflow-hidden` on the shared dialog surface (for example Profile) had the same WebKit scroll offset. [#110](https://github.com/soodoh/openfit/issues/110) moved this fix into the shared primitive as `scroll="body"` and `DialogBody`, and the Exercises dialogs now use it.
- Lookup names are shown as stored, title-cased; the seeded “Body Only” equipment appears as such, and an exercise without equipment as Bodyweight.
