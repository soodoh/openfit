# Tempo chart study · throwaway prototype

For [Define the visual language for progress charts and exercise history](https://github.com/soodoh/openfit/issues/69): which presentation reads fastest on a phone without sacrificing dates, units, or exact values?

From the prototype checkout:

```sh
python3 -m http.server 4190 --bind 127.0.0.1 --directory apps/openfit/src/prototypes/tempo-charts
```

Open [the chart study](http://127.0.0.1:4190/). Use the bottom arrows (or ←/→) to cycle. Sample and Theme are independent and stay the same when cycling. Try the chart and the exact values in **Many observations**, then **One observation**, **No history**, **Unweighted history**, and **Dense + outlier** in Light and Dark. System follows the browser/OS.

| Specimen                                       | Weekly volume                             | Muscle group balance                | Exercise history                                                     |
| ---------------------------------------------- | ----------------------------------------- | ----------------------------------- | -------------------------------------------------------------------- |
| [A · Signal](http://127.0.0.1:4190/?variant=A) | Zero-based columns                        | Directly labeled 0–100% bars        | Dated points and line, broken at a recorded session with no estimate |
| [B · Ledger](http://127.0.0.1:4190/?variant=B) | Exact values in a compact table           | Group, set count, and share columns | Exact values and explicit missing estimates in session rows          |
| [C · Dots](http://127.0.0.1:4190/?variant=C)   | Weekly positions on a zero-based dot plot | Dots on common 0–100% tracks        | Dated points without a line                                          |

All three use the same fixtures, including real zeros in the weekly buckets, missing estimates in exercise history, and a record that isn't the latest point. A and C disclose the same exact values that B shows inline; no tooltip is required. Muscle rows always show the count and reported percentage. A single muscle group can legitimately be 100%; a single weighted week is shown at its real date; a single exercise estimate is a dated value, not a trend. The outlier sample uses a linear scale with no minimum inflated bar height. The thick dash at zero is a genuine zero, not missing data. This week is identified with a bold date and a labeled readout even when a mark is too short for a visible outline. The PR diamond denotes the matching estimated one-rep max record, not just the maximum visible observation; the dashboard PR badge uses a trophy and text.

The **Contrast audit** shows the pairs used by the studio, calculated for both themes from the rendered CSS tokens. The specimens use opaque Tempo card surfaces (`#FFFFFF` / `#241E33`) for plots and muted surfaces (`#ECE7F5` / `#211B2E`) for inset wells. Grid guides and tracks are decorative; dated labels, figures, and mark position carry the data. This is a contrast check for the specimens, not an audit of the app or a claim of whole-page conformance.

Only chart excerpts are mocked, using consistent sample data rather than real accounts so rare cases can be compared in one click. The progression fixtures contain comparable pound-based estimates; they do not simulate conversion, and missing estimates are not plotted as zero or labeled as measured lifts. The actual product has an eight-week dashboard window, existing 30-day summary/distribution, and an exercise history payload with session dates and estimates. No new metrics, navigation, modal layout, APIs, or writes are proposed here. Keep this branch out of production.
