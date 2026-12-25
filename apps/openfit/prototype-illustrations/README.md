# PROTOTYPE: exercise illustration style (issue #167)

Throwaway. Never merge. Answers which illustration style, frame count, framing and Light/Dark treatment fit Tempo.

**Verdict:** style A (flat shapes); start and end slides for movements, one image for static holds and steady cardio; 800x450 transparent WebP master plus a 144px thumbnail fitted to the end pose; one transparent asset on a lifted well (`#ece7f5` Light, about `#3d3453` Dark).

Run from `apps/openfit` with a seeded database: `bun run dev`, then open `/exercises?variant=A`. Styles B and C only have the squat. Variants D (bryllim/workout-guide, CC-BY-SA-4.0) and E (free-exercise-db photos) are not committed, so they show broken images here; see `screenshots/base-D-sheet.png` and `screenshots/base-E-sheet.png`.

- `pilot.py`, `full.py`: prompts. `gen.py`: image API client. `process.cjs`: green screen to transparent WebP and thumbnail.
- `raw/pilot/squat-flat-gpt.png`: the style reference every style A frame was generated from.
