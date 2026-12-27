# Tempo Dashboard evidence

Implements [#86](https://github.com/soodoh/openfit/issues/86), following the approved [A · Lift first](https://github.com/soodoh/openfit/issues/68#issuecomment-7448802129) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). It adopts the shell (#82), the shared workout detail (#84) and the Signal charts (#85). No rollout switch, route, permission, API contract or database migration changed.

## What changed

- **Auth readiness:** while the session is unresolved, `/` shows only a neutral “Loading OpenFit” status, and the header shows only the Spotter home link: no guest Browse exercises or theme menu, no tabs or Account. The resolved session then renders exactly one home.
- **Guest landing:** signed-out visitors stay on `/` instead of being redirected to `/signin`. The page has the training-log pitch, a filled **Sign in** to `/signin`, a public **Browse exercises**, and an example of logging sets (beside the pitch from 768px, below the actions on phones). The example is a static figure labeled “Example workout” and “Sample data”, with no form controls. Three short sections explain routines, logging and progress. The landing promises no account creation and changes no auth behavior.
- **Sign-out:** Account › Sign out still lands on `/signin`. Sign in redirects a session it still sees to `/`, and the old `/` used to bounce guests back. With the landing at `/`, a client-side visit to `/signin` sometimes still saw the old session and stopped on the landing (about one sign-out in nine under repetition), even after waiting for the session store to clear. Sign-out now loads `/signin` as a fresh document, which also discards client state.
- **Launch area:** after the **Dashboard** heading, **Today’s workouts** lists the scheduled entries in the API’s existing order, each with name, routine, exercise and set counts and a **Start** action named for the workout. The first Start is filled; the rest are outlined. Start keeps the existing direct entry (`templateId`) and blocks every other start while it runs. **New workout** opens the existing New Session form (template still optional), and **Browse routines** goes to `/routines`.
- **In progress:** the launch area names the workout in progress and marks its scheduled entry **In progress**. Other entries keep a disabled Start, with “Finish the active workout before starting another”, and New workout is hidden. Starts stay unavailable until the active-workout check resolves, and a failed check shows inline recovery. On desktop the launch area repeats **Resume workout** beside the sticky bar’s; on phones only the shell’s Resume above the tabs remains.
- **History before analysis:** **Recent workouts** rows show name, date, duration, set count and a blue PR badge when the analytics report one. A row opens the shared `WorkoutDetailDialog`; closing it returns focus to the row (including WebKit). **View logs** goes to `/logs`. The existing summary metrics follow (sessions this week, total sessions, day streak, routines), then **Progress & Analytics**. From 1024px, progress sits beside Recent workouts and the summary. `ProgressAnalytics` now sizes its grid with container queries, so its cards stack in the narrower column. At the Signal captures' widths its layout is unchanged.
- **States:** today’s workouts, recent workouts and the summary each have a loading status and an inline “Couldn’t load …” message with **Try again**; neither is shown as an empty list or zeros. With history but nothing scheduled, the launch area says “No workouts scheduled for today.” With no history and no schedule, it says “Log your first workout. Start empty, or create a routine to reuse next time.” Recent workouts then says “Finished workouts will appear here.” Progress keeps its explanation of what completed workouts will show there. New workout stays available in both states.
- **New workout trigger:** `CreateSessionButton` takes a label and variant. It and the recent-workout rows now use the shared `focusOpener` helper from the Routines slice on click, so dialogs return focus to them in WebKit. This also applies to Logs’ New Session.

## Visual baselines

New references; no earlier home assertions existed:

- [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/home.spec.ts/): `home-guest-light.png` (full page) and `home-dashboard-light.png` (viewport: launch area with two scheduled workouts, New workout, Browse routines and the start of Recent workouts above the tabs).
- [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/home.spec.ts/): `home-guest-dark.png` and `home-dashboard-dark.png` (full page, progress beside Recent workouts and the summary).

The dashboard fixture registers its own user with a routine scheduled for Wednesday, finished workouts with sets, and the lookups those need, at a fixed clock of `2026-04-08T12:00:00Z`. The second routine day’s creation time is moved one second later, because the API orders same-second days by id. Stats and analytics are computed from the server’s real clock, so their requests are fulfilled with fixed payloads (as the Register capture does for provider status). The user and lookups are removed afterward.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2 home.spec.ts
# Intentionally refresh only the home references:
apps/openfit/scripts/visual-test.sh app --update home.spec.ts
```

## Behavior checks

- `src/routes/index.test.tsx` (Vitest browser mode, hooks mocked at `@/hooks`):
  - Auth and guest: the neutral pending state; the guest landing and its links; the static example’s rows and its lack of controls; the feature headings.
  - Launch area: scheduled order and labels, start through `templateId` with other starts blocked, start failure, in-progress identification without concurrent starts, and the desktop-only launch Resume (by viewport).
  - States: loading and failed active check, loading, failed or empty schedule vs. first workout; recent rows (exact text, PR cue, detail and focus); loading and failed history vs. empty; summary values vs. loading and failed with no zeros; the analytics retry.
  - Layout: phone reading order at 390px and progress beside Recent workouts at 1280px.
- `src/components/layout/Header.test.tsx`: brand-only chrome while auth is pending, guest chrome once signed out, signed-in chrome once signed in.
- `e2e/tests/dashboard/dashboard.spec.ts` (production build):
  - Readiness and guest: get-session is held to check the pending state for guests and signed-in users, with no main content, guest links or theme menu. The guest landing’s Browse exercises and Sign in work, and the example has no controls.
  - Start and Resume: a routine with two days scheduled for the browser’s weekday is rendered in the API’s order. Start opens that workout. Back on the Dashboard it is named In progress, its entry is marked, the other Start is disabled and New workout is gone. The launch Resume shows at 1280px and hides at 390px, where the shell Resume returns to the same session ID.
  - Layout and states: section order at 390px and placement at 1280px; held then failing Recent workouts show loading, then the error, and recover with Try again; a first workout (fulfilled empty responses) keeps New workout. New workout opens the existing form and returns focus on Escape. Recent detail and Edit return focus to the row, and View logs opens Logs.
- **Updated selectors:** `e2e/pages/dashboard.page.ts` now uses role and name locators scoped to the main landmark’s regions. It drops the old welcome, stat-card, Quick Access and `cursor-pointer` class selectors. `auth.setup.ts`, `auth.helper.ts`, `login.spec.ts` and `logout.spec.ts` wait for the Dashboard heading instead of “Welcome back”. `logout.spec.ts` now expects the guest landing at `/` after sign-out (it used to expect a redirect). `shell.spec.ts` checks that progress clears the phone tabs after scrolling, replacing the removed Quick Access card. `create-session.spec.ts` opens the form through New workout.

```sh
bun run lint
bun run test:coverage
docker build --tag openfit:e2e-86 --file apps/openfit/Dockerfile .
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-86 --port 3118
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-86 --port 3118 -- --project=chromium --project=mobile-safari --retries=0 --repeat-each=2 dashboard/dashboard.spec.ts logs/calendar.spec.ts
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-86 --port 3118 -- --project=chromium --project=mobile-safari --retries=0 sessions/create-session.spec.ts shell.spec.ts
apps/openfit/scripts/visual-test.sh app --repeat 2
apps/openfit/scripts/visual-test.sh components
```

## Local results

- Lint and `tsc --noEmit` passed.
- `test:coverage` passed 1,374 tests and met all thresholds. The new dashboard components have full line coverage.
- PR E2E passed 92 cases with three existing fixture-dependent skips. It now has fewer skips than earlier slices because the conditional View all check became the deterministic View logs journey.
- After merging the Admin slice (#91), PR E2E passed 95 cases with `--retries=0` and four skips (Admin's touch-only case and the three existing fixture-dependent skips), and the app visual suite matched all 40 captures on two repeats. The component suite again matched 10 of 11 references, failing only the known Dark foundations ARM difference.
- Also after the merge, `logout.spec.ts` and `shell.spec.ts` passed 111 of 111 in Chromium and mobile WebKit with `--repeat-each=5 --retries=0`, which covers the sign-out change. Vitest passed 1,357 tests after the merge; the lower count comes from the Admin slice's test consolidation.
- Dashboard and Logs passed in Chromium and mobile WebKit on two repeats (49 of 49). `create-session` and `shell` also passed in both, which covers New workout, the routine template start and sign-out to guest chrome.
- The app visual suite matched every reference on two repeats, including the four new ones.
- The component suite matched 10 of 11 references, including all four Signal captures, so the container-query grid is pixel-identical there. The Dark foundations specimen showed the [previously documented](tempo-shared-controls.md#visual-evidence) ARM-emulation difference. This slice changes no token or global style.
- After also merging Routines (#88) and Exercises (#89): lint passed, and Vitest passed 1,353 tests and met all thresholds. The app visual suite matched every Dashboard and guest reference on two repeats. Its one failure is the Routines `routines-split-workspace-dark.png` capture, where the day panel's scroll offset differs by 24px. That capture also fails both repeats of the full suite on the bare integration commit (`8993e696`), and it passes when `routines.spec.ts` runs alone, so it predates this slice. Its reference was left unchanged. PR E2E passed 92 cases with `--retries=0` and three existing skips. The lower count reflects the Exercises slice consolidating its specs. Mobile WebKit passed Dashboard, Logs, Logout, shell and create-session (33 of 33) after the Routines merge. The component suite again matched 10 of 11 references, failing only the known Dark foundations ARM difference.

## Known limits

- The references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye; compare them on native Linux/amd64 in CI.
- The pending-state checks hold the client’s get-session request. They don’t inspect the server-rendered HTML before hydration.
- On phones the launch area relies on the shell’s Resume row. Mobile WebKit emulation checks its visibility and target, not physical safe areas. On a physical iPhone, start a scheduled workout, return to the Dashboard, and check that Resume above the tabs and the last progress card remain reachable in portrait and landscape.
