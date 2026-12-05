# Active workout · Tempo prototype

Throwaway decision aid for [Redesign the active workout experience and logging ergonomics](https://github.com/soodoh/openfit/issues/67), not production code. The proposed shell and tokens don't exist in the app yet, so this is an isolated `/workout` preview with fixtures rather than a mode in the live route. It needs no login, database, API, or application environment variables. State is in memory; reload or use **OF → Reset sample workout** to start fresh.

From this worktree's root, with workspace dependencies installed:

```sh
bun apps/openfit/src/prototypes/active-workout/serve.ts
```

Open <http://127.0.0.1:4187/workout?variant=A>. Use the floating switcher, Left/Right when no field or modal is focused, or the `variant` URL parameter. Switching preserves fixture edits. To try on a phone, append `--lan` on a trusted local network and open the shown network URL with `/workout?variant=A` appended.

| Variant            | Mobile                                                                                                                                           | Desktop                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| **A · Open cards** | Scroll through collapsible exercise groups. Edit and mark any set in place. The suggested next set is highlighted without moving the list.       | Same grouped cards; proposed numeric columns align within each card.  |
| **B · Set focus**  | One large active set with a thumb-reachable completion action. Completion advances; the queue and Previous/Next recover context or change order. | Queue and set editor side by side.                                    |
| **C · Ledger**     | One scannable table. Tap a value or set label to edit in a sheet; complete separately from the far-right column.                                 | Compact ledger with direct editing and a previous-performance column. |

### Compare what matters

- Start on bench set 3. Change the load and log it, then correct a logged set. Compare field reach, accidental-tap risk, and whether the next set is obvious without hunting.
- Log both movements in one superset round. Check that the full exercise name and round stay clear. The row has no rest; the face pull starts rest. Try Rest, pause or skip, and resume logging.
- Try the timed hold (its work timer is separate from rest), change units under set details, and check which values and scope the exercise menu shows for plate calculation and bulk edit.
- Open Finish while some sets are unlogged, return to logging, then finish into Logs. Before finishing, leave for Dashboard, visit Exercises, and resume: the workout state remains, and the Back action now returns to Exercises. **OF → Appearance** switches Light, Dark, and System.

The fixture demonstrates placement and ergonomics, not production persistence, alerts, drag-and-drop, exercise management, or routine mutations. The finish screen illustrates the routine-linked case. It is not a specification or an accessibility conformance claim.
