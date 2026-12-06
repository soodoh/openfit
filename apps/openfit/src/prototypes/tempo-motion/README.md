# Tempo motion lab — throwaway prototype

Specimen for [Define motion and feedback for workout actions and shared overlays](https://github.com/soodoh/openfit/issues/76), part of the OpenFit redesign decision map. No production route, network, real workout data, saved preferences, or platform alerts. Do not merge this branch.

Open [`index.html`](index.html) in a browser. No install or server is needed. From the repo root on macOS:

```sh
open apps/openfit/src/prototypes/tempo-motion/index.html
```

1. Compare **Quiet**, **Accent**, and **Reduced** on the same actions. The OS reduced-motion preference takes precedence. Use **Phone preview** for the sheet and a wide window for the desktop ledger and dialog.
2. Log set 1 to start the shortened 12-second rest. Pause or let it expire. Set 2 has no configured rest. Check that nothing opens or moves focus when a set logs or rest expires.
3. Set **Next save** to **Fails once** and try logging or finishing. Retry without leaving the row or review.
4. Reorder the exercise groups with the handle and then with the up/down buttons. Confirm Finish to see the optional toast alongside a durable result. In the app the successful finish returns to Logs; this demo stays here so you can inspect the feedback.
5. Repeat in Light and Dark. **Reset specimen** restores the workout without changing the lab controls for theme, layout, or motion.

**Selected:** Quiet. See the decision ticket for the approved contract; Accent is kept here only for comparison. This file is a specimen, not a component or implementation reference for the data model. Plus Jakarta Sans is bundled locally under its [OFL license](fonts/plus-jakarta-sans-OFL.txt).
