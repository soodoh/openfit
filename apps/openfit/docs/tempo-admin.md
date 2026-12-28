# Tempo Admin evidence

Implements [#91](https://github.com/soodoh/openfit/issues/91), following the approved [Ledger](https://github.com/soodoh/openfit/issues/75#issuecomment-7450863895) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). No rollout switch, route, permission, API contract, exercise-editor field or database migration changed.

## What changed

- **Areas and collections:** Admin keeps **Shared Entities** and **Users**. Shared Entities lists Exercises and the five lookup collections in a sidebar from 1024px, and in a labeled **Collection** picker above the results on narrower screens. Exercises is the default. The `/admin` route guard, the Account menu entry and the API's admin checks are unchanged.
- **Ledger:** each collection is one region with a heading, description, a labeled search, **Rows per page** (10, 20, 50 or 100), its results, and page navigation with the result range, Previous, a direct **Page** choice and Next. Search and page-size changes return to page 1 as before. If a deletion empties the last page, the ledger moves to the new last page. From 768px the results are a table with a caption and column headers: Exercises show name, level, category, equipment, primary muscles and actions; Users show email, role and actions; lookups show name and actions. Below 768px they become divided rows: the full name or email first, trailing actions, then wrapped metadata labeled for assistive technology. Missing values show "—" in the table and are left out of touch rows.
- **Actions:** every row has a visible **Edit** (or **Edit role** for users) with a record-specific name, such as "Edit exercise Barbell Bench Press". Exercises and lookups also have an always-visible **More actions for …** trigger with a **Delete** item. Users have Edit role only; there is no Add user. **Add exercise** and **Add [lookup]** stay at the collection heading. Controls are 36px with a precise pointer and at least 44 × 44px with touch or below 640px.
- **Editing:** lookup add/edit and Edit role use the shared dialog: centered on desktop, a bottom sheet on phones. The lookup form has a visible **Name** label, **Cancel**, and **Add [type]** or **Save changes**. The existing "[Type] name is required" validation now marks and describes the field and focuses it; a failed save keeps the draft with the error inline. A changed draft survives Escape and backdrop presses. A pending save keeps its button focusable but ignores further submits. The role choice is now labeled **Role**. The exercise form keeps its title, fields and behavior. [#482](https://github.com/soodoh/openfit/issues/482) later added an **Unassisted version** picker for the Assisted load type, which offers only shared exercises.
- **Deletion:** **Delete [type]?** names the record in quotes, explains that the change is permanent and, for exercises, that one used by workouts or routines is archived instead, keeping their sets. An archived exercise stays in the ledger with Edit only, because it can still block deleting its category or equipment. [#571](https://github.com/soodoh/openfit/issues/571) split its badge into **Removed** and **Retired**, made deleting a built-in exercise always archive it (the confirmation says so), and marks built-in lookups **Built-in**, with no Edit or Delete. Focus starts on **Cancel**; only **Delete [type]** is filled destructive. A failure keeps the dialog, the record name and the error, and Delete can be retried. Exercise deletion previously closed the dialog before the request finished and dropped failures; it now waits for the result like lookups.
- **Focus return:** closing an editor or confirmation returns focus to its trigger (Add, Edit, Edit role or More actions). After a deletion, focus moves to the collection heading.
- **States:** the ledger distinguishes loading, request failure (with Retry and the search unchanged), no matches (with Clear search, which refocuses the search) and an empty collection.
- **Shared `Pagination` defaults:** the primitive in `src/components/ui/Pagination.tsx` changed for every caller. It is now a `<nav>` named by a required `label` prop (such as "Exercises pages") instead of an unlabeled `div`. It shows the range in a polite live region with an en dash ("Showing 1–20 of 57"), Previous and Next named "Previous page" and "Next page" (their text hides below 640px), and a **Page** select ("2 of 3") only when there is more than one page. It no longer renders numbered page buttons with ellipses or a page-size select, and it takes one `onPageChange` instead of `onPrevPage`, `onNextPage` and `onPageSizeChange`. Callers that want a page size render their own control, as **Rows per page** now does beside it. Its only consumer is `src/components/admin/AdminCollection.tsx`, which serves the Exercises, Users and lookup ledgers. App-level evidence: `admin.spec.ts` "an administrator searches and pages the exercise ledger" (Next, the Page choice and Rows per page), the 320px mobile WebKit page-control checks, and both Admin visual references.
- **Exercise editor data fix:** the exercise form asked for lookups with `pageSize=1000`, which the lookups API rejects (maximum 100), so Edit and Add exercise never finished loading. The form now requests pages of 100 until it has every lookup. The API is unchanged. If a lookup request fails, the form replaces its spinner with an inline error and a **Retry** that refetches only the failed lookups; the submit button stays disabled until they load (`ExerciseFormModal.test.tsx`).

## Visual baselines

New references, with no earlier Admin assertions to replace:

- [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/admin.spec.ts/) `admin-ledger-light.png`: Shared Entities with the sidebar and the Exercises table, including long names, each level, and an exercise with no equipment or primary muscles.
- [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/admin.spec.ts/) `admin-touch-rows-dark.png`: the full page, with the Collection picker, divided touch rows with wrapped metadata, and page navigation.

The fixture registers the first user (an administrator in the disposable visual database), stores the palette, creates seven exercises and their lookups through the admin API, and removes the user, exercises and lookups afterward.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2 admin.spec.ts
# Intentionally refresh only the Admin references:
apps/openfit/scripts/visual-test.sh app --update admin.spec.ts
```

## Behavior checks

- `e2e/tests/admin/admin.spec.ts`, against the seeded production container:
  - A newly registered regular user is sent from `/admin` to `/`, gets 403 from `/api/admin/users` and `isAdmin: false` from `/api/admin/check` (Chromium and mobile WebKit).
  - Desktop: the Exercises table headers; Next, the Page choice and Rows per page (which returns to page 1); search; Edit exercise opens the unchanged form with the record loaded and Escape returns focus to Edit; no matches and Clear search.
  - Add, validate, edit and delete a uniquely named equipment record: inline required error with focus, the draft surviving Escape, focus back on Add and Edit, a named confirmation that starts on Cancel and returns focus to More actions, and focus on the heading after deletion. Leftovers are removed through the API (Chromium and mobile WebKit).
  - Mobile WebKit at 320px: the Collection picker, 44px non-overlapping Edit and More actions, 44px page controls, no horizontal scroll, the delete confirmation as a full-width bottom sheet with both actions in view, focus return after Cancel, and Users with Edit role only.
- Vitest browser mode (`AdminPage.test.tsx`, `AdminDialogs.test.tsx`, `Pagination.test.tsx`, `use-admin.test.ts`) covers the table and touch-row semantics at 1280 and 320px, collection navigation in both layouts, lookup validation and failed-save recovery, add, delete confirmation, failure and retry, focus return, role editing, loading/failure/no-match/empty states, paging and page clamping, pending duplicate-submit guards, and paged lookup loading for the exercise form.

```sh
bun run lint
bun run test:coverage
apps/openfit/scripts/e2e-pr.sh --port 3115
apps/openfit/scripts/e2e-pr.sh --port 3115 -- --project=chromium --project=mobile-safari --retries=0 e2e/tests/admin/admin.spec.ts
apps/openfit/scripts/visual-test.sh app
apps/openfit/scripts/visual-test.sh components
```

Local results, after merging the integration branch with Login, Profile, Signal and the screenshot retirement:

- Lint and typecheck passed.
- Vitest passed 1,342 tests (`test:coverage` met all thresholds; 90.59% branches).
- PR E2E passed 98 cases. Five were skipped: the four existing fixture-dependent skips and the Admin touch case, which runs only with touch input.
- Mobile WebKit passed the four Admin cases that run there; the desktop ledger case is skipped by design. Before the Signal merge, `admin`, `shell` and `shared-controls` passed 12 of 12 run cases in mobile WebKit.
- The app visual suite matched every reference (twice with `--repeat 2` before the Signal merge, once after), and the component suite matched all 11 references.

## Known limits

- The references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye. Compare them on native Linux/amd64 in CI.
- Mobile WebKit emulation covers the 320px layout, touch targets and focus return, not a physical device. In WebKit emulation after resizing to 320 × 640, Playwright measured the delete sheet's lower edge up to 9px beyond the viewport, with both actions at least 99% in view (the remainder is sub-pixel rounding). On a physical iPhone, open a lookup editor with the software keyboard displayed and check that Name, Cancel and Save stay reachable in portrait and landscape.
