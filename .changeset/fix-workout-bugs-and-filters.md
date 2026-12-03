---
"openfit": patch
---

Fix workout timer icons, profile unit defaults, fractional weights, exercise filtering, and session creation flow.

- Swap `WorkoutTimer` `-10s` / `+10s` icons to match their actions.
- Apply user profile default repetition/weight units and inherit previous set values when creating sets and set groups.
- Support fractional weights via a `real` database column (`0002_workout_set_weight_real`) and decimal parsing.
- Combine `/exercises` search with active dropdown filters and apply muscle/equipment filtering in SQL before pagination.
- Navigate to `/workout` when starting a new active session, prevent duplicate active sessions in `EditSessionModal`, and invalidate dashboard queries on session mutations.
