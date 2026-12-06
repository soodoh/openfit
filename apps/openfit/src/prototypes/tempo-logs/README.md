# Tempo · Workout Logs study (throwaway prototype)

For [Redesign the Logs calendar and workout detail flows](https://github.com/soodoh/openfit/issues/72): what should the month grid reveal, where should a busy day's workouts appear, and how should users get from a summary to editing?

From the prototype checkout, run:

```sh
python3 -m http.server 4193 --bind 127.0.0.1 --directory apps/openfit/src/prototypes/tempo-logs
```

Open [Workout Logs](http://127.0.0.1:4193/logs/). Change layouts with the floating arrows (or ←/→ outside fields, calendar days, and dialogs). Use the avatar for Light/Dark/System. Layout and theme are shareable in the URL; sample edits are local to the page and reset on reload.

| Layout                                                    | Month and overflow                                                                                                                             | Detail and edit                                                                            |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [A · Day rail](http://127.0.0.1:4193/logs/?variant=A)     | Date and exact count in the grid; all workouts for the selected day below it on phones and beside it on desktop. No separate overflow control. | Open a workout row; one Edit workout action opens the complete metadata form.              |
| [B · Direct month](http://127.0.0.1:4193/logs/?variant=B) | Phone: date and exact count; tap the day for a sheet with all workouts. Desktop: three short workout entries, then an anchored +N more list.   | Open a summary; name, timing, rating, and notes are edited individually inside the detail. |
| [C · Month agenda](http://127.0.0.1:4193/logs/?variant=C) | Compact calendar above a chronological list of the month's workouts. Tap a day to jump to that group; an empty day inserts an empty entry.     | Open a workout row; one Edit workout action opens the complete metadata form.              |

Try at **320–390px** and on desktop:

1. Open **Tue, May 19** (the simulated Today and busiest day). Find **Recovery walk**, the fourth workout. Edit the notes, then return to the same day without reselecting it. In Direct month on desktop, get there through **+1 more**.
2. Pick **Wed, May 20** (empty). Can you understand that nothing was logged and find the date-specific Add workout action? Cancel it. Use a month arrow and return via Today.
3. Try **4+ stars**, search by a workout name or note, and switch to the existing List view. Tab into the calendar and use the arrow keys to move across dates. Compare Light and Dark.

This standalone replica under the existing `/logs` path holds the [Tempo tokens](https://github.com/soodoh/openfit/issues/64#issuecomment-7447335689), [shell](https://github.com/soodoh/openfit/issues/63#issuecomment-7447386552), and [primitive rules](https://github.com/soodoh/openfit/issues/66#issuecomment-7447484246) fixed while keeping the busy month reproducible without signing in or seeding a database. The shell is illustrative. Calendar/List, search/rating, inspect, and metadata edits use sample data only; there are no API calls or real mutations. Active logging and set editing are not part of this study. Do not merge this branch.
