# Tempo Signal charts evidence

Implements [#85](https://github.com/soodoh/openfit/issues/85), following the approved [A · Signal](https://github.com/soodoh/openfit/issues/69#issuecomment-7449058027) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). No rollout switch, route, permission, API contract, calculation or database migration changed. Dashboard placement and the exercise dialog layout are left to their own slices.

## What changed

- **Shared chart components** live in `src/components/progress/`: `WeeklyVolumeCard`, `MuscleGroupBalanceCard`, `EstimateProgressionCard`, `AssistedProgressionCard`, `PersonalRecordBadge` and a native `ValuesDisclosure`. Pure presentation helpers (scales, compact ticks, peak week and the per-session estimate series) are in `src/lib/signal-charts.ts`. Each plot measures its width and draws its SVG at 1:1, so labels stay at the 12/16 caption size; dates thin out from the current week back instead of shrinking.
- **Weekly volume:** the existing eight buckets as equal-spaced violet columns on a labeled, zero-based linear scale with compact ticks (no broken scale or minimum bar height). A true zero is a short baseline dash. The current week is outlined when tall enough, its date is bold, and a **This week** readout gives volume and sessions even when it is zero. **Peak week** is a separate readout and is never labeled a record. The 30-day total is its own metric. The hint labels the measure as weight × reps with the reported unit, or omits the unit when none is reported. With no volume in the period, the card says so and distinguishes completed sessions that added none from no sessions.
- **Muscle group balance:** supplied order, exact set counts and shares always visible, one neutral track and one violet fill per row on a shared 0–100% scale (no minimum width, so 2% stays 2%), and a section-level message when there are no groups.
- **Exercise history:** a dated line of per-session estimated 1RMs spaced by elapsed time, with a labeled weight scale and the latest estimate with its date. A recorded session without an estimate breaks the line and appears as **No estimate**; measured weights are no longer plotted as estimates. One estimate shows its dated value and asks for another to see a trend. History without any estimate shows **No weighted estimates yet** and keeps Recent sessions. Assisted and bodyweight exercises have no estimates, so they show their record cards, Recent sessions and, when linked, the assisted progress chart below.
- **Assisted to unassisted progress** (added by [#487](https://github.com/soodoh/openfit/issues/487)): `AssistedProgressionCard` charts an unassisted exercise and all its assisted versions on the History tab of each of them, even one without sessions of its own. It needs a visible link and an unassisted version with the Bodyweight load type.
  - The history API's optional `assistedProgress` holds the points, picked by `buildAssistedProgress` (`src/lib/assisted-progress.ts`) from every finished session rather than the 20 returned. Each exercise gets one point per session: its record set within that session alone, so the personal record rules decide which sets qualify and which set wins.
  - Plain sets lie on an always visible **Body weight** line, assistance below it and added weight above it. Labels never show a negative weight. More reps at the same load leave the line flat; the headline and **Session values** show the reps.
  - Each exercise has its own line and legend entry, told apart by mark shape and dash as well as color. The diamond stays reserved for records, which this chart doesn't mark. Dates include the year when the range crosses into another one.
  - A single point shows its value without a plot, and no points show no card.
- **Personal records:** the record is matched by the session that holds the Est. 1RM personal best: the history API returns that `sessionId` on every personal-best record. The earliest session to reach a value holds the record, so matching a best is not a new record and an exact tie keeps the earlier session, as dashboard analytics does for tied sessions. Within one session the set reached first holds it; only a strictly greater value moves a record to a later session. Only that session gets the blue diamond, the **Est. 1RM PR** readout, the PR row in Session estimates and an **Est. 1RM PR** badge in Recent sessions. If the record is older than the 20 returned sessions, the readout says so and nothing visible is promoted. An assisted exercise badges the holder of **Least Assistance**, and a bodyweight exercise the holders of **Heaviest Added Weight** and **Most Reps**, which can be one session. Dashboard record rows use the blue trophy-plus-text **PR** badge and keep their route into exercise details.
- **Exact values without hover:** **Weekly values**, **Session estimates** and **Session values** are `<details>` disclosures (44px summary targets) with tables of dates, values, units, sessions and sets. Each plot also has a text summary as its accessible name.
- **States:** Progress & Analytics now distinguishes loading, a load failure (with Try again, wired to the query refetch), no progress data, and real zeros. Exercise history keeps its distinct loading, error, no-history and no-estimate states.

## Visual baselines

New references, with no earlier chart assertions to replace:

- [`signal.visual.tsx`](../visual/components/__screenshots__/signal.visual.tsx/) `signal-progress-light-1280.png` and `signal-progress-dark-390.png`: Progress & Analytics with a zero week, outlined current week, peak week, muscle balance and a PR row; the Dark phone capture has **Weekly values** open. Opening it grows the card, and Chromium either reused the raster tile under the card's top corners or repainted it. The two states differ by one shade on 57 edge pixels, so this reference failed intermittently in CI (runs 47904246423, 47909274135 and 47927688649). The components runner now disables partial rasterization, so every capture paints the repainted state (see [Visual regression testing](visual-testing.md#capture-inputs)). The reference was replaced with CI's native Linux/amd64 capture of the repainted state, which is pixel-identical to the local runner's output.
- `signal-history-light-390.png` and `signal-history-dark-1280.png`: exercise history with a missing estimate (line break) and the PR diamond and badge; the Light phone capture has **Session estimates** open.

- `signal-assisted-light-390.png` and `signal-assisted-dark-1280.png`: two assisted versions, one of them archived, with plain and weighted sets of the unassisted exercise across a new year; the Light phone capture has **Session values** open.

The same test asserts contrast on the rendered surfaces: every series mark, the zero dash and the PR diamond at 3:1, tick labels, disclosure labels and PR badge text at 4.5:1.

```sh
apps/openfit/scripts/visual-test.sh components
# Intentionally refresh only the Signal references:
apps/openfit/scripts/visual-test.sh components --update signal.visual.tsx
```

## Behavior checks

Vitest browser mode (`unit-browser`):

- `src/lib/signal-charts.test.ts`: zero-based and outlier volume scales, padded estimate scale (flat and near-zero), compact ticks, latest peak week, chronological series with gaps, PR identity by `sessionId` (a date-and-estimate tie marks only the record's session; a record whose session is not returned marks nothing, even beside a visible session with the same date and value).
- `ProgressAnalytics.test.tsx`: measure, unit and 30-day labels; This week and Peak week readouts with no record wording; eight columns with exact tick labels and zero/current/bar marks; keyboard-opened **Weekly values** rows; a zero current week; no volume vs. no sessions; unit omitted; 320px fit with 12px SVG labels and a 44px disclosure; muscle order, exact text and measured 45/35/18/2% and 100% fills; PR badge and route into details; load failure with retry vs. empty.
- `ExerciseHistoryTab.test.tsx`: time-spaced points, the line break at a missing estimate, tick labels, PR mark only on the record session (in the plot, values table and Recent sessions), a record outside the returned sessions, keyboard Tab/Enter to **Session estimates** with exact rows including **No estimate**, one estimate, no estimates, no history vs. loading vs. error, no unit or record, and 20 dense sessions at 320px.
- `src/routes/api/exercises.$id.history.test.ts` asserts `sessionId` on each personal-best record, and for assisted progress: the same chart for every linked exercise, all sessions, archived versions, load type changes and hidden links. `-exercise-visibility.test.ts` checks that another user's assisted exercise never shows.
- `src/lib/assisted-progress.test.ts` covers which set represents a session, and `signal-charts.test.ts` the scale around zero.
- `AssistedProgressionCard.test.tsx`: marks around the **Body weight** line spaced by time, a line and legend entry per exercise, a flat line with more reps, one session with both exercises, one point, dates across a year, keyboard-opened **Session values** and 40 sessions with a long name at 320px.
- `e2e/tests/exercises/unassisted-version.spec.ts` opens the chart from both exercises, in Chromium and iPhone WebKit.
- `ExerciseDetailModal.test.tsx` and `src/routes/index.test.tsx` keep the History tab and dashboard integration covered, including the analytics error and retry wiring.

```sh
bun run lint
bun run test:coverage
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-85 --port 3111
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-85 --port 3111 -- --project=chromium --project=mobile-safari --retries=0 dashboard/dashboard.spec.ts exercises/exercises-list.spec.ts
apps/openfit/scripts/visual-test.sh components
apps/openfit/scripts/visual-test.sh app
```

Local results:

- Lint and typecheck passed.
- `test:coverage` passed and met all thresholds; every new file has full line coverage.
- PR E2E passed 89 cases with four existing fixture-dependent skips. Dashboard and Exercises passed in Chromium and mobile WebKit (55 passed, two existing skips).
- The app visual suite matched every reference, before and after merging the Profile slice. The component suite matched the four new Signal references and the button and shared-controls references. The Dark foundations specimen showed the [previously documented](tempo-shared-controls.md#visual-evidence) ARM-emulation difference; this slice changes no token or global style.

At the time, no PR E2E spec asserted these charts, so no page objects or selectors changed.

## Known limits

- The references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye; compare them on native Linux/amd64 in CI.
- Touch operation relies on native `<details>`/`<summary>` and is exercised by click in Chromium, not on a physical device. On an iPhone, open **Session estimates** in the exercise dialog and **Weekly values** on the dashboard and check that the tables scroll within their surfaces.
- The history API returns the 20 most recent sessions, so an older Est. 1RM record is reported in text but never plotted. Assisted progress covers every session.
