---
"openfit": minor
---

Improve active workout mobile ergonomics, rest timer alerts, toast feedback, and navigation polish.

- Add numeric/decimal mobile keypads, mobile-safe set-row wrapping, inline per-set rest time editing, and a sticky active-workout summary bar with live duration, progress, rest countdown, and Finish button.
- Persist active rest timer state across navigation/reloads in `sessionStorage` with Web Audio chime, vibration, optional browser notifications, and a mute toggle.
- Make routine day actions accessible on touch devices and keyboard focus.
- Add global toast notifications with mutation error surfacing and **Undo** on set deletion.
- Add active-route styling, a live **Active Workout** pill, and a quick theme switcher to the header, plus a **My Gym** equipment filter on `/exercises`.
