# OpenFit brand study

Throwaway prototype for [Refresh OpenFit brand mark, wordmark lockup, and PWA visual identity](https://github.com/soodoh/openfit/issues/65). Which silhouette reads best across the App shell, Login flow, a 16px browser tab, and the installed app?

From the root of this prototype checkout:

```sh
python3 -m http.server 4176 --bind 127.0.0.1
```

Open [the study](http://127.0.0.1:4176/apps/openfit/src/prototypes/brand-identity/) and use the floating arrows or ←/→. No dependencies, sign-in, or database are required. You can also open `index.html` directly; serving it enables the shareable URL controls.

- `?variant=spotter` — **Spotter**: simplified dumbbell, horizontal lockups.
- `?variant=cadence` — **Cadence**: rising rep bars, quiet shell badge, stacked Login lockup.
- `?variant=open-set` — **Open Set**: open O and set bar, mark-only fallback in a narrow shell, leading Login lockup.

Append `&mode=light`, `&mode=dark`, or `&mode=system`. Try a viewport under 390px, and use the Login preview’s account link to check the register heading and brand together. The fixture is inert. Form layout, nav, typeface, exact colors, and the breakpoint in the preview do not settle their own decisions.

## PWA treatment to review

- **Running app:** Where supported, match the browser’s `theme-color` to the resolved app chrome surface in Light and Dark. An OS media query can seed the initial value; it does not account for an explicit OpenFit override. Keep the running value in sync with the resolved app theme, including OS changes in System mode.
- **Cold launch:** One static manifest color pair, using the final palette’s Light shell surface as the fallback `theme_color` and Light canvas as `background_color`. This preview keeps its pale launch card fixed when the app theme changes; a launch can briefly differ from an explicitly Dark app. Export the installed icon in one stable, high-contrast treatment across modes.
- **Assets:** Use the same mark, opted into each surface deliberately: a themeable in-app SVG, a simplified brand-tile SVG favicon checked at 16px, conventional 192px/512px PNG manifest icons, a separate opaque 512px maskable PNG with all important artwork in the centered 80%-diameter safe zone, and a 180px PNG Apple touch icon. No wordmark in platform icons. The install row models the crops; it is not a device install test.

References: [MDN: Define app icons](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Define_app_icons), [MDN: Manifest theme color](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/theme_color), [MDN: Browser theme color](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/theme-color).
