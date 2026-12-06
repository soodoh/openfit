# openfit

## 0.8.0

### Minor Changes

- 8938757: Add user custom exercises, JSON/CSV data export & import, and PWA / self-hosted readiness.
  - Allow authenticated users to create, edit, and delete their own custom exercises (`0004_add_exercise_created_by`) with strict per-user visibility and ownership isolation.
  - Add `GET /api/export` and `POST /api/import` supporting OpenFit JSON backups and Strong/Hevy-compatible CSV workout logs (with CSV formula-injection escaping), accessible from a new **Data** tab in Profile Settings.
  - Add `manifest.webmanifest` and PWA meta tags and remove external Google Fonts CDN links for offline and privacy-friendly self-hosting.
- 8938757: Add previous performance hints, exercise history charts, progress analytics, and PR badges.
  - Show inline `Prev:` performance hints during active workouts backed by `GET /api/exercises/last-performance`.
  - Add an **Overview / History** tab to `ExerciseDetailModal` (`GET /api/exercises/:id/history`) with personal bests (Max Weight, Est. 1RM, Best Set Volume), progression chart, and recent session logs.
  - Add **Progress & Analytics** cards on the Dashboard (`GET /api/dashboard/analytics`) featuring an 8-week volume bar chart, 30-day muscle group balance, clickable personal records, and PR badges on sessions.
- 8938757: Add workout log list/filter views, today's scheduled workouts, and post-workout summary with routine sync.
  - Add a Calendar/List view toggle, session search and rating filters, and a full day-sessions overflow popover on `/logs`.
  - Surface **Today's Scheduled Workout** cards on the Dashboard based on scheduled routine weekdays with one-click start/resume.
  - Replace the basic end-session prompt with a **Finish Workout Summary** modal showing duration, sets, total volume, star rating, notes, and optional **Update Routine Template** or **Save as New Routine** actions.
- 8938757: Add superset UI support, optional per-set RPE/RIR tracking, and a barbell plate calculator.
  - Add multi-exercise `SUPERSET` set-group UI with superset badges, per-exercise set numbering and `Prev:` hints, an **Add Exercise to Superset** modal, and a multi-exercise **Add Set / Add Round** dropdown.
  - Add optional per-set RPE/RIR tracking (`0003_add_workout_set_rpe`) with a compact inline selector popover and full preservation across template cloning and undo delete.
  - Add a configurable lb/kg **Barbell Plate Calculator** popover with bar weight presets and a visual plate stack breakdown.
- 8938757: Improve active workout mobile ergonomics, rest timer alerts, toast feedback, and navigation polish.
  - Add numeric/decimal mobile keypads, mobile-safe set-row wrapping, inline per-set rest time editing, and a sticky active-workout summary bar with live duration, progress, rest countdown, and Finish button.
  - Persist active rest timer state across navigation/reloads in `sessionStorage` with Web Audio chime, vibration, optional browser notifications, and a mute toggle.
  - Make routine day actions accessible on touch devices and keyboard focus.
  - Add global toast notifications with mutation error surfacing and **Undo** on set deletion.
  - Add active-route styling, a live **Active Workout** pill, and a quick theme switcher to the header, plus a **My Gym** equipment filter on `/exercises`.

### Patch Changes

- 8938757: Fix workout timer icons, profile unit defaults, fractional weights, exercise filtering, and session creation flow.
  - Swap `WorkoutTimer` `-10s` / `+10s` icons to match their actions.
  - Apply user profile default repetition/weight units and inherit previous set values when creating sets and set groups.
  - Support fractional weights via a `real` database column (`0002_workout_set_weight_real`) and decimal parsing.
  - Combine `/exercises` search with active dropdown filters and apply muscle/equipment filtering in SQL before pagination.
  - Navigate to `/workout` when starting a new active session, prevent duplicate active sessions in `EditSessionModal`, and invalidate dashboard queries on session mutations.

## 0.7.0

### Minor Changes

- dcfd093: Support clean graceful shutdown on SIGTERM/SIGINT without external startup wrappers. Avoid scheduling ref'd TanStack Query GC timers during SSR, close the SQLite connection cleanly on process exit, install `tini` as the Docker runtime PID 1 init, fail fast in `docker-entrypoint.sh`, and verify graceful shutdown/restart cycles in CI.

## 0.6.7

### Patch Changes

- 40cfe63: Concentrate registration decisions across signup requests, user creation, and provider status. Honor OIDC provider opt-in consistently, reject unknown creation origins, and keep first-user bootstrap checks fresh. Add login option loading/retry feedback and recover from returned OAuth errors without allowing overlapping attempts.

## 0.6.6

### Patch Changes

- 6995898: Update dependencies and migrate authentication and browser tests for Better Auth 1.7 and Vitest 5. OIDC identity providers must register `/api/auth/callback/<PROVIDER_ID>` as their redirect URI instead of `/api/auth/oauth2/callback/<PROVIDER_ID>`.

## 0.6.5

### Patch Changes

- 6353227: Replace better-sqlite3 with bun:sqlite to eliminate native C++ compilation during Docker builds. Simplifies Dockerfile by using oven/bun:1-alpine as the builder base image and installs production deps directly in the runner stage.

## 0.6.4

### Patch Changes

- ae4515c: Fix deployment base URL issue

## 0.6.3

### Patch Changes

- b093b10: Fix db scripts build for docker

## 0.6.2

### Patch Changes

- a466221: Fix docker build

## 0.6.1

### Patch Changes

- 51fa7f5: Fix docker build

## 0.6.0

### Minor Changes

- c920742: Migrate to tanstack/start + other fixes

## 0.5.1

### Patch Changes

- fd901c3: Reduce docker image size

## 0.5.0

### Minor Changes

- 9c61666: Migrated from Convex to SQLite, React Query, Drizzle, and BetterAuth

## 0.4.1

### Patch Changes

- 0b82e7e: Fix all in one image

## 0.4.0

### Minor Changes

- 69e6020: Add all-in-one Docker image for simplified self-hosting
  - New `docker/all-in-one/` with single-container deployment combining nginx, Convex backend, and Next.js
  - Automatic database initialization on first run
  - Updated GitHub Actions to publish:
    - `ghcr.io/soodoh/openfit:latest` - All-in-one image (recommended)
    - `ghcr.io/soodoh/openfit-standalone:latest` - Next.js only (requires separate Convex)

## 0.3.3

### Patch Changes

- 1c8d9e2: Fix missing NEXT_PUBLIC_CONVEX_URL in Docker builds
  - Set placeholder URL during Docker build so Next.js bakes it into client JS
  - Entrypoint script replaces placeholder with actual runtime value

## 0.3.2

### Patch Changes

- 7d1190e: Fix missing CSS/static assets in Docker image
  - Copy `public/` and `.next/static/` to standalone output directory
  - Required for Next.js standalone mode to serve static assets correctly

## 0.3.1

### Patch Changes

- 69ba8bb: Add semver version tags to Docker publish workflow
  - Docker images now include major and major.minor tags (e.g., `0`, `0.2`)
  - Allows users to pin to rolling version tags for automatic updates within a version range

## 0.3.0

### Minor Changes

- c48176c: Add "End Session" button to active workout page
  - Added a red "End Session" button at the bottom of the current session page
  - Clicking the button sets the session's `endTime` to the current timestamp
  - Automatically navigates back to the workout logs list after ending
  - Uses the existing `sessions.update` mutation for consistency

## 0.2.3

### Patch Changes

- 41f5121: New logo/favicon assets

## 0.2.2

### Patch Changes

- cf03e04: More UI enhancements

## 0.2.1

### Patch Changes

- 491ae14: Upgrade tailwind

## 0.2.0

### Minor Changes

- 7b8ab8d: UI enhancements, almost feature complete

### Patch Changes

- fd3cbf7: Test workflow after checkout update
