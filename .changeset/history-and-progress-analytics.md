---
"openfit": minor
---

Add previous performance hints, exercise history charts, progress analytics, and PR badges.

- Show inline `Prev:` performance hints during active workouts backed by `GET /api/exercises/last-performance`.
- Add an **Overview / History** tab to `ExerciseDetailModal` (`GET /api/exercises/:id/history`) with personal bests (Max Weight, Est. 1RM, Best Set Volume), progression chart, and recent session logs.
- Add **Progress & Analytics** cards on the Dashboard (`GET /api/dashboard/analytics`) featuring an 8-week volume bar chart, 30-day muscle group balance, clickable personal records, and PR badges on sessions.
