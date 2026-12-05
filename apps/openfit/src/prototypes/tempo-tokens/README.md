# OpenFit / Tempo token studio

Throwaway prototype for [Define color palette, semantic tokens, typography scale, and elevation system](https://github.com/soodoh/openfit/issues/64). The three palettes use identical specimens on purpose. Layout, navigation, icons, sample data and operations are illustrative, not product decisions. No installation, database, sign-in or external network requests. This branch is not intended to merge.

From the repository root:

```sh
bun apps/openfit/src/prototypes/tempo-tokens/serve.mjs
```

Open [the studio](http://127.0.0.1:4184/?variant=violet&font=jakarta&mode=both&rhythm=standard). The floating switcher or left/right arrow keys select `violet`, `teal` (Lagoon), or `rose` (Clay). Toggle the typeface or density independently. Light and Dark are side by side on wider screens and stack on mobile; switch to Light-only or Dark-only to keep the specimen near the top. Try the timer and tab across the fields/buttons to judge numeric stability and focus. The studio doesn't change your device or app theme.

The reference lists the exact hex values, type scale, spacing, radii, and contrast pairs for the selection. All three palettes can be audited offline:

```sh
bun apps/openfit/src/prototypes/tempo-tokens/serve.mjs --audit
```

Contrast is computed from opaque sRGB tokens following [WCAG 2.2 contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) and [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html). Subtle borders and tint differences are decorative: keep the identifying outlines, visible focus, and text/icon state cues. A passing token audit is not, by itself, whole-app conformance.

The locally served variable Latin WOFF2 files are unmodified assets from `@fontsource-variable/plus-jakarta-sans@5.3.0` and `@fontsource-variable/geist@5.3.0`. Their SIL OFL 1.1 licenses and copyright notices are in `fonts/`. The prototype uses Latin-only assets for the sample; that does not limit production font coverage. See [Investigate self-hosted typography and variable font options for Vite + TanStack Start](https://github.com/soodoh/openfit/issues/61#issuecomment-7444242685) for production bundling and licensing guidance.
