# OpenFit visual direction study

Throwaway prototype for [Choose OpenFit's visual direction via interactive aesthetic prototypes](https://github.com/soodoh/openfit/issues/62). Which personality, surface treatment, and contrast character should OpenFit carry into the design system?

From the repository root, install dependencies with `bun install --frozen-lockfile` and run:

```sh
cd apps/openfit && bun --bun vite --config src/prototypes/visual-direction/vite.config.ts
```

Open http://127.0.0.1:4175. Switch directions with the floating controls or left/right arrow keys, and compare Light and Dark. The same fake workout and weekly figures appear throughout. You can edit and log the last set and undo it; nothing persists. The studio runs without authentication, a database, remote fonts, or changes to normal app routes.

- `?variant=field` — **Field Notes**: warm paper, editorial typography, ruled logbook.
- `?variant=grid` — **Power Grid**: squared instrument panels, bold numerals and a single signal color.
- `?variant=tempo` — **Tempo**: soft layers, rounded forms and a progress-first overview.

Nav, sample mark, numbers, and workout actions are illustrative, not decisions about the final routes, brand, tokens, or logging workflow. Keep this code off main.
