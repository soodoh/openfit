# Research: Self-Hosted Typography and Variable Font Options for OpenFit (Vite 8 + TanStack Start + Tailwind CSS v4)

**Ticket:** Wayfinder `#61` — _Investigate self-hosted typography and variable font options for Vite + TanStack Start_  
**Project Context:** `apps/openfit` (`GPL-3.0-only`, TanStack Start `^1.170.0`, React `19.3.1`, Vite `^8.4.1`, Tailwind CSS `^4.3.5` via `@tailwindcss/vite`, self-hosted with zero external CDN requests).

---

## Summary

All major open-source variable font families distributed via `@fontsource-variable/*` are licensed under **SIL OFL 1.1**, which can be safely bundled and self-hosted alongside OpenFit's **GPL-3.0-only** web application as separate font assets (mere aggregation), provided the fonts remain unmodified and their copyright notices and `OFL.txt` license texts are included in the repository and distributed builds. For Vite 8 + TanStack Start + Tailwind CSS v4, installing `@fontsource-variable/*` packages via Bun and preloading only the critical `latin` variable `.woff2` file in `apps/openfit/src/routes/__root.tsx` via Vite's `?url` import gives content-hashed immutable caching, zero external CDN requests, and minimal FOUT. Crucially, primary-source OpenType inspection shows that **DM Sans** lacks `tnum` (tabular numerals) and should be avoided for standalone numeric fitness UI, whereas **Geist** (`29.4 KB`), **Plus Jakarta Sans** (`27.3 KB`), **Instrument Sans** (`30.1 KB`), **Archivo** (`34.9 KB`), and **Inter** (`48.3 KB`) all include verified `tnum` support.

---

## Findings

### 1. License Compatibility with `GPL-3.0-only`

1. **Claim:** **SIL OFL 1.1** is a free copyleft font license that is _not_ a GPL-compatible code license, but OFL-licensed WOFF2 font files **can be bundled and self-hosted alongside a `GPL-3.0-only` web application as an aggregate**, without relicensing either the application or the fonts.  
   **Sources:** [FSF GNU License List (`#SILOFL`)](https://www.gnu.org/licenses/license-list.html#SILOFL), [SIL OFL FAQ](https://openfontlicense.org/ofl-faq/), [GNU GPL FAQ (`#MereAggregation`)](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation).  
   **Support:** direct evidence (FSF and SIL primary policy texts) + interpretation (applying aggregate rules to self-hosted web app font assets).  
   **Confidence:** high.
   - **Direct evidence:** FSF classifies SIL OFL 1.1 under _Licenses for Fonts_ (not _GPL-Compatible Free Software Licenses_) as "a free copyleft license for fonts" whose sole unusual clause (requiring bundled software when selling a font) is "harmless." SIL's OFL FAQ explicitly states: _"Fonts licensed under the OFL can be freely included alongside other software under FLOSS (Free/Libre and Open Source Software) licenses"_ and _"Only the portions based on the Font Software are required to be released under the OFL. The intent of the license is to allow aggregation or bundling with software under restricted licensing as well."_ The GNU GPL FAQ (`#MereAggregation`) states that an aggregate of separate works distributed together is permitted under the GPL even when the other work's license is GPL-incompatible, provided you do not restrict rights granted by each individual license.
   - **Compliance requirements for OpenFit (direct evidence from SIL OFL FAQ):**
     - Do **not** relicense the font files under GPL-3.0.
     - Include the original copyright notice(s) and full OFL 1.1 license text (`LICENSE` from `@fontsource-variable/*`) in the repository and self-hosted distribution (e.g., `THIRD_PARTY_LICENSES` / Docker image; Vite does not automatically copy `node_modules/@fontsource-variable/*/LICENSE` into `.output/public/`).
     - Keep WOFF2 font files unmodified (do not subset or edit glyphs while retaining Reserved Font Names). SIL OFL FAQ explicitly permits WOFF/WOFF2 compression without renaming _only_ when the underlying font data is unchanged and metadata is preserved unaltered—which unmodified `@fontsource-variable/*` packages built from upstream Google Fonts satisfy.

2. **Claim:** **Apache License 2.0** and **MIT (Expat)** are explicitly **GPL-3.0-compatible** free software licenses.  
   **Sources:** [FSF GNU License List (`#apache2`)](https://www.gnu.org/licenses/license-list.html#apache2), [FSF GNU License List (`#Expat`)](https://www.gnu.org/licenses/license-list.html#Expat).  
   **Support:** direct evidence.  
   **Confidence:** high.
   - Because `apps/openfit/package.json` specifies `"license": "GPL-3.0-only"`, Apache 2.0's incompatibility with GPLv2 does not apply; FSF explicitly lists Apache 2.0 as _"compatible with version 3 of the GNU GPL"_ and Expat/MIT as _"compatible with the GNU GPL."_

---

### 2. Candidate Variable Font Families (Verified Licenses, Axes, `tnum`, and Exact Latin WOFF2 Sizes)

All package metadata, OpenType feature tables (`tnum`), and exact byte sizes below were verified directly against Fontsource's compiled font inspection pages (`fontsource.org/fonts/<id>/about`) and the published `@fontsource-variable/*@5.3.0` npm file manifests via jsDelivr's package API (`data.jsdelivr.com/v1/packages/npm/@fontsource-variable/<id>@5.3.0?structure=flat`).

3. **Claim:** Among top open-source variable sans-serifs, **Inter**, **Geist**, **Plus Jakarta Sans**, **Manrope**, **Instrument Sans**, **Archivo**, **Space Grotesk**, **Bricolage Grotesque**, and **Public Sans** all include verified OpenType `tnum` (tabular figures) under `OFL-1.1`, whereas **DM Sans** lacks `tnum`.  
   **Sources:** Fontsource `/about` pages for [Inter](https://fontsource.org/fonts/inter/about), [Geist](https://fontsource.org/fonts/geist/about), [Plus Jakarta Sans](https://fontsource.org/fonts/plus-jakarta-sans/about), [DM Sans](https://fontsource.org/fonts/dm-sans/about), [Instrument Sans](https://fontsource.org/fonts/instrument-sans/about), [Manrope](https://fontsource.org/fonts/manrope/about), [Archivo](https://fontsource.org/fonts/archivo/about), [Space Grotesk](https://fontsource.org/fonts/space-grotesk/about), [Bricolage Grotesque](https://fontsource.org/fonts/bricolage-grotesque/about), [Public Sans](https://fontsource.org/fonts/public-sans/about), [Source Sans 3](https://fontsource.org/fonts/source-sans-3/about), [IBM Plex Sans](https://fontsource.org/fonts/ibm-plex-sans/about), [JetBrains Mono](https://fontsource.org/fonts/jetbrains-mono/about), and [Geist Mono](https://fontsource.org/fonts/geist-mono/about); [jsDelivr npm `@5.3.0` file manifests](https://data.jsdelivr.com/v1/packages/npm/@fontsource-variable/inter@5.3.0?structure=flat).  
   **Support:** direct evidence.  
   **Confidence:** high.

| Family (`@fontsource-variable/*`)               | Aesthetic Category                 | License | Variable Axes & Weight Range                | Italic?      | `tnum` Verified?                                | Latin Normal WOFF2 (`wght` / multi-axis)                                       |
| ----------------------------------------------- | ---------------------------------- | ------- | ------------------------------------------- | ------------ | ----------------------------------------------- | ------------------------------------------------------------------------------ |
| **Inter** (`inter`)                             | Precision / Utilitarian UI         | OFL-1.1 | `wght` 100–900, `opsz` 14–32                | Yes (`ital`) | **Yes** (`tnum`)                                | **48.3 KB** (`wght`) / **72.9 KB** (`standard` = `wght`+`opsz`)                |
| **Geist** (`geist`)                             | Modern Tech / Precision UI         | OFL-1.1 | `wght` 100–900                              | Yes (`ital`) | **Yes** (`tnum`)                                | **29.4 KB** (`wght`)                                                           |
| **Archivo** (`archivo`)                         | Athletic / Condensed Neo-Grotesque | OFL-1.1 | `wght` 100–900, `wdth` 62–125               | Yes (`ital`) | **Yes** (`tnum`)                                | **34.9 KB** (`wght`) / **90.1 KB** (`wdth`+`wght`)                             |
| **Space Grotesk** (`space-grotesk`)             | Technical / Sport-Industrial       | OFL-1.1 | `wght` 300–700                              | No           | **Yes** (`tnum`)                                | **22.3 KB** (`wght`)                                                           |
| **Plus Jakarta Sans** (`plus-jakarta-sans`)     | Geometric / Modern Studio          | OFL-1.1 | `wght` 200–800                              | Yes (`ital`) | **Yes** (`tnum`)                                | **27.3 KB** (`wght`)                                                           |
| **Manrope** (`manrope`)                         | Clean Geometric UI                 | OFL-1.1 | `wght` 200–800                              | No           | **Yes** (`tnum`)                                | **24.8 KB** (`wght`)                                                           |
| **DM Sans** (`dm-sans`)                         | Geometric Studio                   | OFL-1.1 | `wght` 100–1000, `opsz` 9–40                | Yes (`ital`) | **No** (absent in v4.004)                       | _(deprioritized for numeric UI)_                                               |
| **Instrument Sans** (`instrument-sans`)         | Editorial / Contemporary Sans      | OFL-1.1 | `wght` 400–700, `wdth` 75–100               | Yes (`ital`) | **Yes** (`tnum`)                                | **30.1 KB** (`wght`) / **57.3 KB** (`wdth`+`wght`)                             |
| **Bricolage Grotesque** (`bricolage-grotesque`) | Expressive Editorial Display       | OFL-1.1 | `wght` 200–800, `wdth` 75–100, `opsz` 12–96 | No           | **Yes** (`tnum`)                                | **41.3 KB** (`wght`) / **76.9 KB** (`opsz`+`wght`) / **131.5 KB** (`standard`) |
| **Public Sans** (`public-sans`)                 | Neutral / High-Legibility UI       | OFL-1.1 | `wght` 100–900                              | Yes (`ital`) | **Yes** (`tnum`)                                | **26.8 KB** (`wght`)                                                           |
| **Source Sans 3** (`source-sans-3`)             | Humanist / Warm Legibility         | OFL-1.1 | `wght` 200–900                              | Yes (`ital`) | _Unverified_ (`pnum` listed, `tnum` absent)     | _(verify default tabular glyphs before choosing)_                              |
| **IBM Plex Sans** (`ibm-plex-sans`)             | Industrial Humanist                | OFL-1.1 | `wght` 100–700, `wdth` 75–100               | Yes (`ital`) | _Unverified_ (neither `tnum` nor `pnum` listed) | _(verify default tabular glyphs before choosing)_                              |
| **Geist Mono** (`geist-mono`)                   | Monospace Companion                | OFL-1.1 | `wght` 100–900                              | Yes (`ital`) | **Inherent** (monospace)                        | **23.1 KB** (`wght`)                                                           |
| **JetBrains Mono** (`jetbrains-mono`)           | Monospace Companion                | OFL-1.1 | `wght` 100–800                              | Yes (`ital`) | **Inherent** (monospace + `zero`)               | **40.4 KB** (`wght`)                                                           |

_Researcher inference (mobile fitness legibility):_ For a mobile-first workout tracker (set/rep tables, rest timers, weight inputs, compact cards), `tnum` (`tabular-nums`) prevents horizontal jitter during live countdowns and keeps weight/rep columns aligned vertically. Choosing a UI sans with native `tnum` lets OpenFit use a **single variable font** for most numeric UI and optionally add a compact monospace (`Geist Mono` at `23.1 KB`) only for hero rest timers or PR badges. Note also that **Manrope**, **Space Grotesk**, and **Bricolage Grotesque** lack true italic variable files (browsers would synthesize oblique if italics are used).

---

### 3. Bundling, Preloading, and Performance in Vite 8 + TanStack Start + Tailwind CSS v4

4. **Claim:** **`@fontsource-variable/*` imported through Vite CSS/TS is superior to placing raw `.woff2` files in `public/`**, because Vite automatically rebases `url()` references, emits content-hashed immutable assets, and keeps fonts same-origin with zero CDN requests.  
   **Sources:** [Fontsource Vite Guide](https://fontsource.org/docs/guides/vite), [Vite Static Asset Handling](https://vite.dev/guide/assets).  
   **Support:** direct evidence.  
   **Confidence:** high.
   - Vite's official docs recommend _"prefer importing assets unless you specifically need the guarantees provided by the `public` directory"_ because `public/` files are copied as-is without content hashing (risking stale caches on updates).
   - **Subsetting & build-size tradeoff (direct evidence from `@fontsource-variable/inter@5.3.0/wght.css`):** Importing `@fontsource-variable/inter/wght.css` declares 7 `@font-face` blocks (`cyrillic-ext`, `cyrillic`, `greek-ext`, `greek`, `vietnamese`, `latin-ext`, `latin`), each with `font-display: swap` and `unicode-range`. At **runtime**, browsers only download the subset(s) matching glyphs on the page (e.g., `latin` = `48.3 KB`). At **build time**, Vite emits all 7 `.woff2` files into `.output/public/assets/`.
   - **Latin-only / custom `font-display` option (direct evidence from [Fontsource Font Display Guide](https://fontsource.org/docs/getting-started/display)):** If OpenFit wants `font-display: optional` (eliminating FOUT/CLS on slow mobile connections) or wants to emit _only_ the `latin` subset into `.output/public/assets/`, Fontsource documents writing a single `@font-face` in `globals.css` pointing to `url(@fontsource-variable/<pkg>/files/<pkg>-latin-wght-normal.woff2) format('woff2-variations')`. Vite still rewrites and hashes the file while Bun/npm manages package updates and `LICENSE` provenance.

5. **Claim:** In OpenFit's current TanStack Start root route (`apps/openfit/src/routes/__root.tsx`), preloading the critical `latin` `.woff2` via Vite's `?url` import inside `head().links` eliminates CSS-to-font discovery waterfall during SSR.  
   **Sources:** [Fontsource Preloading Guide](https://fontsource.org/docs/getting-started/preload), [TanStack Start CSS Styling Guide](https://tanstack.com/start/latest/docs/framework/react/guide/css-styling), local `apps/openfit/src/routes/__root.tsx`.  
   **Support:** direct evidence.  
   **Confidence:** high.
   - OpenFit currently loads `globals.css` via `import appCss from "@/styles/globals.css?url"` and `links: [{ rel: "stylesheet", href: appCss }]`. TanStack Start docs note that `?url` stylesheets are rendered from `head().links` during SSR (dynamic Early Hints, not Start manifest-managed CSS inlining), whereas side-effect imports (`import "@/styles/globals.css"`) are manifest-managed (supporting static Early Hints and experimental `server.build.inlineCss`).
   - Either CSS pattern works with Fontsource, and adding a single preload link for the primary `latin` normal `.woff2` in `head().links`—**never preloading all subsets or italic/secondary weights**—gives the browser the font URL in the initial SSR HTML:

     ```ts
     import geistLatinWoff2 from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url";
     // In createRootRoute({ head: () => ({ links: [ ... ] }) }):
     {
       rel: "preload",
       as: "font",
       type: "font/woff2",
       href: geistLatinWoff2,
       crossOrigin: "anonymous",
     }
     ```

     _(Note: `crossOrigin: "anonymous"` is required by the HTML/Fetch spec for font preloads even on same-origin requests, otherwise the browser fetches the font twice.)_

6. **Claim:** Tailwind CSS v4 wires self-hosted fonts directly inside `@theme` in `apps/openfit/src/styles/globals.css` via `--font-sans`, `--font-display`, and `--font-mono`, and supports default `font-feature-settings` plus the built-in `tabular-nums` utility.  
   **Sources:** [Tailwind CSS v4 `font-family` Docs](https://tailwindcss.com/docs/font-family), [Tailwind CSS v4 `font-variant-numeric` Docs](https://tailwindcss.com/docs/font-variant-numeric), local `apps/openfit/src/styles/globals.css`.  
   **Support:** direct evidence.  
   **Confidence:** high.
   - Any CSS `@import` (such as `@import "@fontsource-variable/geist";`) must be placed **above** `@import "tailwindcss";` in `globals.css` (or imported in `__root.tsx`), because CSS requires `@import` rules to precede other rules.
   - Example `@theme` block for `apps/openfit/src/styles/globals.css`:

     ```css
     @import "@fontsource-variable/geist";
     @import "@fontsource-variable/geist-mono";
     @import "tailwindcss";

     @theme {
       --font-sans: "Geist Variable", ui-sans-serif, system-ui, sans-serif;
       --font-display: "Geist Variable", ui-sans-serif, system-ui, sans-serif;
       --font-mono: "Geist Mono Variable", ui-monospace, SFMono-Regular, monospace;
     }
     ```
   - Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) on set/rep inputs, weight totals, workout stats, and timers; Tailwind v4 also allows setting `--font-sans--font-feature-settings: "cv02", "cv03", "cv04", "cv11";` directly in `@theme` if stylistic sets are desired.

---

### 4. Concrete Recommendation Matrix

| Option & Aesthetic Mood                                                             | Display / UI / Mono Pairing                                                              | `@fontsource-variable/*` Packages                                                                             | License | `tnum` Verified                   | Latin Normal WOFF2 Payload                                                 | Best Fit / Tradeoffs                                                                                                                                            |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------- | --------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Clean Tech-Minimal / Precision** _(lightest full-range pair)_                  | **Geist** (display + UI) + **Geist Mono** (timers/PRs)                                   | `@fontsource-variable/geist`<br>`@fontsource-variable/geist-mono`                                             | OFL-1.1 | Yes (`tnum`) + Monospace          | **29.4 KB** + **23.1 KB** = **52.5 KB**                                    | Full 100–900 weight range + italics in both families; crisp compact legibility on mobile; smallest total payload for a 2-family system.                         |
| **2. Warm Modern Fitness Studio** _(matches OpenFit's `#22223b`/`#f2e9e4` palette)_ | **Plus Jakarta Sans** (display + UI) + **Geist Mono** (or **JetBrains Mono**)            | `@fontsource-variable/plus-jakarta-sans`<br>`@fontsource-variable/geist-mono`                                 | OFL-1.1 | Yes (`tnum`) + Monospace          | **27.3 KB** + **23.1 KB** = **50.4 KB** _(or `67.7 KB` w/ JetBrains Mono)_ | Approachable geometric warmth without sacrificing `tnum` alignment; 200–800 weight range + italics.                                                             |
| **3. Athletic / Utilitarian Precision** _(maximum legibility & optical sizing)_     | **Inter** (display + UI) + **JetBrains Mono** (optional)                                 | `@fontsource-variable/inter`<br>`@fontsource-variable/jetbrains-mono`                                         | OFL-1.1 | Yes (`tnum`) + Monospace (`zero`) | **48.3 KB** (`wght`) or **72.9 KB** (`opsz`+`wght`) _(+ **40.4 KB** mono)_ | Gold-standard small-size mobile UI legibility and rich OpenType features; heavier payload than Geist/Plus Jakarta Sans, especially if loading `opsz`.           |
| **4. Editorial / Kinetic Athletic Display** _(high-contrast brand personality)_     | **Archivo** (`wdth`+`wght` display) + **Instrument Sans** (UI) + **Geist Mono** (timers) | `@fontsource-variable/archivo`<br>`@fontsource-variable/instrument-sans`<br>`@fontsource-variable/geist-mono` | OFL-1.1 | Yes (`tnum`) across all           | **34.9 KB** (`wght`) or **90.1 KB** (`wdth`) + **30.1 KB** + **23.1 KB**   | Condensed bold athletic headlines via Archivo's `wdth` axis (`62–125`) paired with compact, refined UI; highest payload if 3 families + `wdth` axis are loaded. |

**Recommended integration pattern for all options:**

1. Install `@fontsource-variable/<pkg>` in `apps/openfit/package.json` via `bun add`.
2. Import only the needed axes (`@fontsource-variable/<pkg>/wght.css`, or a custom `@font-face` in `apps/openfit/src/styles/globals.css` if `font-display: optional` or strict Latin-only build output is desired).
3. Preload **only** the primary UI font's `*-latin-wght-normal.woff2?url` in `apps/openfit/src/routes/__root.tsx` `head().links` with `crossOrigin: "anonymous"`.
4. Wire `--font-sans`, `--font-display`, and `--font-mono` in `@theme` in `apps/openfit/src/styles/globals.css`, and use Tailwind's `tabular-nums` utility on all numeric workout metrics.
5. Copy each bundled font's `LICENSE` (OFL-1.1 + copyright notice) into a `THIRD_PARTY_LICENSES.md` (or `LICENSES/` directory) shipped in the repo and Docker build.

---

## Contradictions

- **DM Sans `tnum` support:** Secondary web articles (e.g., [FontFYI's DM Sans Guide](https://fontfyi.com/blog/dm-sans-font-guide/)) claim `font-feature-settings: "tnum" 1` works on DM Sans. However, direct inspection of the compiled DM Sans v4.004 variable font on [Fontsource (`dm-sans/about`)](https://fontsource.org/fonts/dm-sans/about) shows `tnum` is **not present** in its OpenType feature table. Primary compiled-font evidence supersedes the secondary blog claim.
- **SIL OFL 1.1 "GPL compatibility" shorthand:** Community discussions (e.g., Wikipedia / GitHub issues) often state simply that "SIL OFL is GPL-incompatible." While accurate for _combining code under a single license_, both the [SIL OFL FAQ](https://openfontlicense.org/ofl-faq/) and [GNU GPL FAQ (`#MereAggregation`)](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation) confirm that bundling/aggregating unmodified OFL font assets alongside GPL-3.0 software is explicitly permitted.

---

## Missing Evidence

- **Default tabular figures in Source Sans 3 and IBM Plex Sans:** Neither font lists `tnum` on its Fontsource `/about` page (`Source Sans 3` lists `pnum`, which typically implies tabular figures are the default, while `IBM Plex Sans` lists neither `tnum` nor `pnum`). Verifying whether their default digits have uniform advance widths requires inspecting the `.woff2` `hmtx` table directly with `fontTools`/Wakamai Fondue if either family is considered.
- **Actual Lighthouse/CLS measurements in OpenFit's Nitro/Vite 8 production build:** Exact FOUT vs. `font-display: optional` behavior and `server.build.inlineCss` interaction should be verified on a real production build of `apps/openfit` once a font pairing is chosen.
- **Automated `source_check` limitation:** The `source_check` tool returned raw primary passages for manual review (`status: unclear` because automated semantic scoring was unavailable); all licensing conclusions above were verified by reading the retrieved primary FSF and SIL OFL passages directly.

---

## Sources

### Kept (Primary / Authoritative)

- **FSF GNU License List** (`https://www.gnu.org/licenses/license-list.html`) — authoritative classification of SIL OFL 1.1 (`#SILOFL`), Apache 2.0 (`#apache2`), and Expat/MIT (`#Expat`) relative to GPLv3.
- **GNU GPL FAQ (`#MereAggregation`)** (`https://www.gnu.org/licenses/gpl-faq.html#MereAggregation`) — authoritative FSF rule on aggregating separate works with GPL software.
- **SIL Open Font License FAQ** (`https://openfontlicense.org/ofl-faq/`) — authoritative SIL guidance on bundling OFL fonts with FLOSS/software, license notice requirements, and WOFF2 compression without renaming.
- **Fontsource Official Docs — Vite, Variable Fonts, Preloading, Font Display** (`https://fontsource.org/docs/guides/vite`, `https://fontsource.org/docs/getting-started/variable`, `https://fontsource.org/docs/getting-started/preload`, `https://fontsource.org/docs/getting-started/display`) — primary bundler, axis, `?url` preload, and custom `@font-face` guidance.
- **Fontsource Font Metadata & OpenType Inspection (`/about`)** (`https://fontsource.org/fonts/{inter,geist,plus-jakarta-sans,dm-sans,instrument-sans,manrope,archivo,space-grotesk,bricolage-grotesque,public-sans,source-sans-3,ibm-plex-sans,jetbrains-mono,geist-mono}/about`) — primary verification of license, variable axes, and compiled OpenType `tnum` feature presence.
- **jsDelivr npm Package Manifests (`@fontsource-variable/*@5.3.0`)** (`https://data.jsdelivr.com/v1/packages/npm/@fontsource-variable/<pkg>@5.3.0?structure=flat` and `https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.0/wght.css`) — primary verification of exact `.woff2` byte sizes, CSS `unicode-range` subsets, and exported `LICENSE` files.
- **TanStack Start React CSS Styling Docs** (`https://tanstack.com/start/latest/docs/framework/react/guide/css-styling`) — primary SSR stylesheet, `?url` vs. side-effect CSS import, Early Hints, and `inlineCss` behavior.
- **Vite Static Asset Handling Docs** (`https://vite.dev/guide/assets`) — primary guidance on imported assets vs. `public/`, CSS `url()` rebasing, and `?url` imports.
- **Tailwind CSS v4 Typography Docs** (`https://tailwindcss.com/docs/font-family`, `https://tailwindcss.com/docs/font-variant-numeric`) — primary `@theme` `--font-*` variable and `tabular-nums` specification.

### Rejected / Deprioritized

- **FontFYI DM Sans Guide** (`https://fontfyi.com/blog/dm-sans-font-guide/`) — secondary SEO blog; contradicted by primary Fontsource OpenType feature inspection (`tnum` absent in DM Sans).
- **OnlyFonts / FreeFontFinders / FontAlternatives** — secondary aggregator/SEO sites; replaced by direct Fontsource `/about` and jsDelivr npm package data.

---

## Next Steps

1. Pick one target aesthetic pairing from the recommendation matrix (e.g., **Option 1: Geist + Geist Mono** or **Option 2: Plus Jakarta Sans + Geist Mono**) and prototype it on a branch in `apps/openfit` with real workout session screens (set/rep tables, active rest timer, mobile viewport).
2. Decide between standard `@fontsource-variable/<pkg>/wght.css` (`font-display: swap`, multi-subset `unicode-range` for international users) vs. a custom Latin-only `@font-face` with `font-display: optional` if minimizing build output and eliminating FOUT are higher priority than non-Latin script coverage.
3. Add a `THIRD_PARTY_LICENSES.md` file (and include it in the Docker build) containing the OFL-1.1 text and copyright notices for the selected font packages.
