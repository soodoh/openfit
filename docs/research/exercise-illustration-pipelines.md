# Research: Consistent Exercise Illustration Pipelines, Formats, and Licensing for OpenFit (`GPL-3.0-only`)

**Ticket:** Wayfinder `#163` — _Investigate consistent exercise illustration pipelines, formats, and licensing for GPL-3.0_ (Parent map: `#162` — _Own and regenerate OpenFit's Exercise catalog_)  
**Project Context:** `apps/openfit` (`GPL-3.0-only`, TanStack Start `^1.170.1`, React `19.3.1`, Vite `^8.4.2`, Tailwind CSS `^4.3.5`, Nitro Bun preset, Tempo design system with Light/Dark/System themes via `next-themes` `attribute="class"`, iPhone WebKit PR test lane, 100% self-contained repo & Docker image, `~15–25 MB` max bundled asset budget for `300–600` exercises × `1–2` frames).

---

## Summary

Replacing OpenFit's legacy runtime-downloaded `yuhonas/free-exercise-db` JPEG photo set (**1,746 JPEGs / 94.1 MB**) with a self-contained, Tempo-aligned illustration library inside a **15–25 MB** budget is achievable for **under $150 in total generation cost** using either of two primary AI pipelines—while avoiding two subtle traps uncovered during primary-source investigation:

1. **External `<img src="...svg">` breaks Tempo's Light/Dark toggle on Safari/iOS:** Per the W3C/MDN SVG isolation model and active WebKit bugs (`#199134` / `#316640`), external SVGs loaded in `<img>` (including `@unpic/react`'s `<Image>`) cannot read parent CSS custom properties (`var(--primary)`), cannot inherit `currentColor`, ignore OpenFit's `html.dark` class toggle, and ignore `@media (prefers-color-scheme)` / `light-dark()` on Safari/WebKit. True CSS-token-themed SVGs require **inline `<svg>` rendering** (or React-swapped dual Light/Dark files), whereas a single `<img>`-loaded asset requires a **transparent mode-invariant palette** or **soft neutral stage**.
2. **Hosted AI API Terms of Service carry bilateral "no competing AI training" clauses, and pure AI outputs lack U.S. copyright:** Under the U.S. Copyright Office's January 2025 Part 2 Report, prompt-generated images lack human authorship and are uncopyrightable in the U.S., while paid API plans from Recraft, OpenAI, Google Gemini, and Black Forest Labs assign/disclaim ownership and allow commercial & open-source redistribution—subject to a bilateral ToS ban on training competing models. Under FSF's `GPL-3.0` rules (`#MereAggregation` and Section 7), OpenFit should **not** assert `GPL-3.0-only` copyright over raw AI outputs; instead, keep code/schema/scripts under `GPL-3.0-only` and document bundled catalog artwork provenance cleanly in a separate `ASSETS-LICENSE.md` / `public/licenses/` notice. For zero AI-ToS entanglement, only **Blender + MPFB2 (CC0)** renders, **`everkinetic/data` / `bryllim/workout-guide` (`CC-BY-SA-4.0`, one-way compatible with `GPL-3.0-only`)**, or self-hosted **Apache-2.0** weights (`FLUX.2 [klein] 4B`) qualify.

For visual prototype ticket **`#167`**, we recommend benchmarking three concrete pipelines side by side on 5 representative exercises:
1. **Recraft V4 Styles Vector (`recraftv4_styles` / `recraftv4_vector`) → SVGO → Deterministic Palette-to-Token Remapping** (native editable SVG, `$0.05/SVG`, `~$90–$120` with 2× QA retries, native Tempo Light/Dark token adaptation via inline SVG, `~9–22 MB` estimated uncompressed).
2. **Gemini 3.1 Flash Image (Nano Banana 2) or OpenAI GPT Image 2.5/2.6 (Multi-Reference + Multi-Turn Frame 1→Frame 2 Editing) → `sharp` Transparent WebP (800×450)** (best pose/equipment/start-to-end continuity, `~$15–$80` Gemini Batch or `~$18–$72` OpenAI Batch with 2× retries, **`~8–18 MB`** payload cleanly inside budget, mode-invariant transparent palette or neutral stage via `<img>`).
3. **`bryllim/workout-guide` (Everkinetic `CC-BY-SA-4.0`) Control Baseline** (`$0`, zero AI ToS, one-way `GPL-3.0-only` compatible; benchmarked to validate whether custom Tempo generation clearly outperforms adapting existing 302-exercise open SVG art, which averages `27.9 KB`/traced SVG and lacks 16:9 framing and ~150–300 modern exercises).

---

## Findings

### 1. OpenFit Codebase Baseline, UI Slots, and Asset Budget

1. **Claim:** OpenFit currently seeds **1,746 JPEGs (94.1 MB, 55.2 KB avg)** at container startup from `yuhonas/free-exercise-db` (`Unlicense`) into `/data/uploads`, and displays exercise visuals across four distinct container shapes (`40×40` circle, `40×40`/`48×48` rounded square, `1:1` admin grid, and `16:9` detail gallery up to `~592 CSS px` wide).  
   **Sources:** OpenFit codebase ([`apps/openfit/db/seed.ts`](../../apps/openfit/db/seed.ts), [`apps/openfit/src/components/exercises/ExerciseRow.tsx`](../../apps/openfit/src/components/exercises/ExerciseRow.tsx), [`apps/openfit/src/components/exercises/ExerciseDetailModal.tsx`](../../apps/openfit/src/components/exercises/ExerciseDetailModal.tsx), [`apps/openfit/src/components/exercises/AutocompleteExercise.tsx`](../../apps/openfit/src/components/exercises/AutocompleteExercise.tsx), [`apps/openfit/src/components/exercises/ReplaceExerciseModal.tsx`](../../apps/openfit/src/components/exercises/ReplaceExerciseModal.tsx), [`apps/openfit/src/components/admin/ExerciseFormModal.tsx`](../../apps/openfit/src/components/admin/ExerciseFormModal.tsx)), GitHub Git Tree API (`yuhonas/free-exercise-db` `main`).  
   **Support:** direct evidence.  
   **Confidence:** high.

   | UI Slot | File | Container Dimensions & Shape | Container Background Tokens | Fit Mode |
   | --- | --- | --- | --- | --- |
   | Library list row | `ExerciseRow.tsx` | `40×40` (`size-10`) → `48×48` (`sm:size-12`), `rounded-inset` | `bg-primary/10 dark:bg-foreground/10` | `object-cover` |
   | Detail modal header | `ExerciseDetailModal.tsx` | `48×48` (`size-12`), `rounded-inset` | `bg-primary/10 dark:bg-foreground/10` | `object-cover` |
   | Detail modal gallery | `ExerciseDetailModal.tsx` | `aspect-video` (`16:9`), inside `sm:max-w-[40rem]` (`~592 px` wide) | `bg-muted` (`#ece7f5` Light / `#211b2e` Dark) | `object-contain` |
   | Exercise picker / replace | `AutocompleteExercise.tsx`, `ReplaceExerciseModal.tsx` | `40×40` (`h-10 w-10`), `rounded-full` | `bg-muted` | `object-cover` |
   | Admin edit preview | `ExerciseFormModal.tsx` | `aspect-square`, `rounded-lg`, `border` | `bg-muted` | `object-cover` |

2. **Claim:** Tempo's color palette shifts significantly between Light and Dark modes, including shifting Tempo Violet (`--primary`) from deep violet to bright lavender, and switches via a manual 3-way `next-themes` class toggle (`html.dark`) rather than OS media queries alone.  
   **Sources:** [`apps/openfit/src/styles/globals.css`](../../apps/openfit/src/styles/globals.css) (lines 363–429), [`apps/openfit/src/routes/__root.tsx`](../../apps/openfit/src/routes/__root.tsx) (lines 56–69).  
   **Support:** direct evidence.  
   **Confidence:** high.

   | Tempo Token | Light Mode (`:root`) | Dark Mode (`.dark`) | Role in Exercise Illustration Surfaces |
   | --- | --- | --- | --- |
   | `--background` | `#f4f1fa` | `#191525` | Page canvas |
   | `--card` | `#ffffff` | `#241e33` | Modal / card surface |
   | `--muted` | `#ece7f5` | `#211b2e` | Detail gallery & picker backdrop |
   | `--foreground` | `#251b36` | `#f6f0ff` | Primary ink / linework |
   | `--muted-foreground` | `#544965` | `#d0c4e1` | Secondary figure / equipment neutral |
   | `--border` | `#dad3e6` | `#433954` | Subtle frame borders / equipment fills |
   | `--primary` | `#5937b4` | `#c9b4ff` | Tempo Violet — primary target muscle highlight |
   | `--accent` / `--accent-foreground` | `#ebe3ff` / `#492891` | `#3b2d5b` / `#e4d8ff` | Secondary muscle highlight / soft tint |

3. **Claim:** `@unpic/react` (`^1.0.2`, backed by `@unpic/core@1.0.3`) performs **zero image transformation, `srcset` generation, or lazy-loading defaults** for local relative paths such as `/exercises/...` or `/api/uploads/...`.  
   **Sources:** Installed package source `@unpic/core@1.0.3/dist/auto.mjs` (`transformProps`) and `@unpic/react@1.0.2/dist/chunk-SNIEDJZS.mjs`.  
   **Support:** direct evidence.  
   **Confidence:** high.
   - In `auto.mjs`, `cdn ??= getProviderForUrl(props.src) || fallback; if (!cdn) { return props; }` short-circuits before `transformBaseImageProps` whenever `props.src` is a local path with no CDN provider. `@unpic/react` forwards raw props directly to `<img>` (without generating `srcSet`, without computing responsive `sizes`, and without setting `loading="lazy"` or `decoding="async"`).
   - **Implication for OpenFit:** Static catalog assets served from `apps/openfit/public/` (copied into `.output/public` by Vite/Nitro and into the Docker runtime stage at `apps/openfit/Dockerfile:53`) must be **pre-sized and pre-encoded at generation time** to match their target display slots (e.g., `800×450` or `960×540` for the `~592 px` gallery), and components rendering local catalog assets should either use native `<img loading="lazy" decoding="async">` / `<picture>` or a dedicated `<ExerciseIllustration>` component (if inline SVG is chosen).

4. **Claim:** Fitting **300–600 exercises × 1–2 frames** into a **15–25 MB** uncompressed repo/Docker budget sets a strict per-frame ceiling of **12.8–37.9 KB/frame** depending on catalog size and frame count.  
   **Sources:** Budget arithmetic derived from map `#162` standing constraints.  
   **Support:** direct calculation.  
   **Confidence:** high.

   | Catalog Scenario | Total Frames | Budget at 15 MB | Budget at 25 MB |
   | --- | --- | --- | --- |
   | 350 exercises × 2 frames | 700 | 21.9 KB / frame | 36.6 KB / frame |
   | 450 exercises × 1.5 avg frames (2 dynamic / 1 static) | 675 | 22.8 KB / frame | 37.9 KB / frame |
   | 450 exercises × 2 frames | 900 | 17.1 KB / frame | 28.4 KB / frame |
   | 600 exercises × 2 frames | 1,200 | 12.8 KB / frame | 21.3 KB / frame |

---

### 2. Pipeline Options Evaluation

#### A. AI Image Generation Pipelines with Locked Style Reference Sheets

5. **Claim:** Current first-party APIs fall into two distinct architectural classes: **native editable vector generation** (Recraft V4/V4.1) versus **multi-reference / multi-turn raster generation** (Google Gemini 3.1 Flash Image, OpenAI GPT Image 2.5/2.6, Black Forest Labs FLUX.2). Notably, OpenAI `gpt-image-1` and `gpt-image-1.5` reached deprecation/shutdown as of December 1, 2026 (superseded by GPT Image 2.5/2.6), and Google `gemini-2.5-flash-image` is deprecated for March 15, 2027 shutdown (superseded by Gemini 3.1 Flash Image / Nano Banana 2).  
   **Sources:** [Recraft API Docs & Pricing](https://www.recraft.ai/docs), [OpenAI API Docs & Pricing](https://platform.openai.com/docs/guides/image-generation), [Google Gemini API Image Generation & Pricing](https://ai.google.dev/gemini-api/docs/pricing), [Black Forest Labs API Docs & Pricing](https://docs.bfl.ai/).  
   **Support:** direct evidence (official provider documentation; exact per-image effective cost for token-billed models varies with prompt/reference tokens and quality tier).  
   **Confidence:** high (medium-high on exact effective token counts for OpenAI GPT Image 2.6 quality tiers until benchmarked in `#167`).

   | Provider & Active Model(s) | Output Format & Transparency | Style & Pose Consistency Controls | Aspect Ratios | Official API Pricing (Unit / Batch) | Est. Cost: 900–1,200 Frames (incl. 2× QA Retry = 1,800–2,400 calls) | Reproducibility & Scriptability |
   | --- | --- | --- | --- | --- | --- | --- |
   | **Recraft V4 Styles Vector** (`recraftv4_styles` + `recraftv4_vector`) / **V4.1 Vector** (`recraftv4_1_vector`) | **Native editable SVG** (also raster PNG/WebP via `V4 Styles Raster` / `V4.1 Flash V2`); background removal endpoint `$0.002/img` | Programmatic `POST /v1/styles` (`style_id` from **1–10 ref images**, no training); explicit RGB palette (`controls.colors`, `controls.background_color`) | 14 presets incl. **`16:9`**, `1:1`, `4:3` | `V4 Styles Vector`: **$0.05/SVG** (50 units); `V4.1 Vector`: **$0.08/SVG**; `V4 Styles Pro Vector`: **$0.12/SVG**; `V4 Styles Raster`: **$0.035/img**; `V4.1 Flash V2`: **$0.007/img** | `V4 Styles Vector`: **$90–$120** (single pass $45–$60); `V4 Styles Raster`: **$63–$84** | REST API, prepaid non-expiring units ($1 = 1,000 units), deterministic `style_id` UUID; **no multi-turn Frame 1→2 editing** |
   | **Google Gemini 3.1 Flash Image** (*Nano Banana 2*) / `gemini-2.5-flash-image` *(deprecated Mar 2027)* | Raster PNG/JPEG (transparent cutout supported; **always-on invisible SynthID + C2PA** watermark) | Up to **14 reference images** for character & style lock; **multi-turn editing (`previous_interaction_id`)** ideal for Frame 1 → Frame 2 pose transitions | Native **`16:9`**, `1:1`, `3:2`, `4:3`, etc. (1K/2K/4K) | `3.1 Flash Image` 1K: **$0.034–$0.067/img** standard, **~$0.017–$0.034/img Batch (50% off)**; `2.5 Flash Image`: $0.039 ($0.0195 Batch); Context Caching supported | Standard: **$61–$161**; **Batch API: $31–$81** (or ~$15–$40 at lowest 1K tier) | Official JS/TS SDK, Batch API (24h async, 50% off), Context Caching for shared style sheets |
   | **OpenAI GPT Image 2.5 / 2.6** (`gpt-image-2.5-*`, `gpt-image-2.6-*`; `gpt-image-1.x` retired Dec 2026) | Raster PNG/WebP with **native `background: "transparent"`** alpha channel (no surcharge) | Up to **16 reference images** in edit endpoint + **`input_fidelity: "high"`**; multi-turn edit supports Frame 1 → Frame 2 continuity | Preset sizes (e.g., `1024×1024`, `1536×1024` 3:2 — requires safe-zone crop/pad to `16:9`) | Token-billed: $5/1M text in ($1.25 cached), $8/1M img in ($2 cached), $30–$32/1M img out → **~$0.02–$0.06/img** low/med, up to ~$0.21 max; **50% off Batch API** | Standard (med): **~$72–$144**; **Batch API (med): ~$36–$72** | Official JS/TS SDK, Batch API (50% off), 75% prompt caching on reference sheets |
   | **Black Forest Labs FLUX.2** (`[pro]`, `[flex]`, `[max]`, `[klein]`; supersedes `FLUX.1 Kontext`) | Raster PNG/JPEG (no native alpha; needs bg removal) | Multi-reference editing: **up to 8–10 ref images** (`pro`/`flex`/`max`), 4 on `klein`; strong in-context pose editing (Frame 1 → Frame 2) | Arbitrary aspect ratios billed per rounded-up MP | `pro`: **$0.03/MP** T2I / **$0.045/MP** edit; `flex`: $0.05/$0.10; `max`: $0.07; `klein`: ~$0.014–$0.015/MP (`klein 4B` weights **Apache 2.0**) | `pro` (1 MP): **$54–$108**; `klein 4B` self-hosted: **~$0 API** (GPU compute only) | Async POST + polling URL; concurrency caps (6–24 concurrent); self-hostable `klein 4B` avoids all API ToS |

   - **Cross-exercise consistency analysis:**
     - **Style & palette lock:** Recraft's `style_id` + `controls.colors` and OpenAI's `input_fidelity: "high"` + reference sheet are strongest at holding line weights, flat shading, and Tempo Violet muscle accents uniform across 400+ prompts.
     - **2-frame start/end continuity (critical for dynamic lifts):** Independent single-shot generation often drifts camera distance, figure proportions, or barbell/bench geometry between Frame 1 and Frame 2. **Multi-turn image editing** (generating Frame 1 from the locked style sheet, then editing Frame 1 into Frame 2 with Gemini `previous_interaction_id`, OpenAI Images Edit, or FLUX.2 Pro edit) directly anchors camera angle, body proportions, and gym apparatus across both frames.
     - **Anatomical & muscle-highlight fidelity:** All AI image models occasionally misplace secondary muscles (e.g., highlighting quads instead of hamstrings on Romanian deadlifts) or mangle complex cable-pulley routing and finger grips. Any AI pipeline requires a **structured visual QA pass** (budgeting a 1.5×–2× regeneration multiplier in cost estimates above) and deterministic prompt templates driven by OpenFit's structured catalog JSON (equipment, posture, camera angle, primary/secondary muscle zones, Frame 1 vs Frame 2 biomechanics).

#### B. Post-Processing: Optimized Raster (WebP / AVIF) vs. Vector SVG (Native vs. Traced)

6. **Claim:** For flat-shaded editorial exercise illustrations (`800×450`, 16:9), **lossy-RGB + lossless-alpha WebP** (or tuned **4:4:4 AVIF**) via `sharp` hits **~8–18 MB** for 900–1,200 frames—comfortably inside OpenFit's 15–25 MB budget—whereas **tracing AI rasters into SVG** via `vtracer` risks path bloat and exceeding 25 MB unless aggressively color-quantized.  
   **Sources:** [Google WebP Compression Study](https://developers.google.com/speed/webp), [`sharp` Output API Docs](https://sharp.pixelplumbing.com/api-output), [Can I Use — WebP & AVIF](https://caniuse.com/avif), [Jake Archibald — AVIF Has Landed](https://jakearchibald.com/2020/avif-has-landed/), [`visioncortex/vtracer`](https://github.com/visioncortex/vtracer), [`svg/svgo`](https://github.com/svg/svgo), and empirical GitHub Git Tree measurements of `bryllim/workout-guide` (906 PNGs & 906 traced SVGs).  
   **Support:** direct evidence (codec specs + empirical 906-file measurement) + informed projection (scaled to 16:9 resolutions for flat-shaded illustrations).  
   **Confidence:** high for codec properties & WebP range; medium for exact Recraft V4 SVG byte size (must be measured on actual `#167` outputs).

   - **Browser support (`caniuse.com`):**
     - **WebP (with alpha):** Chrome 32+, Firefox 65+, Safari & iOS Safari 14+ (universal).
     - **AVIF (with alpha):** Chrome 85+, Firefox 93+, Safari & iOS Safari 16.4+ (modern universal; aligns with OpenFit's Tailwind v4 / modern browser baseline).
   - **Codec behavior on flat illustrations & line art (`developers.google.com/speed/webp`, `sharp`, Jake Archibald):**
     - Lossless WebP is **~26% smaller** than optimized PNG; **lossy WebP + alpha** is **~3× smaller** than transparent PNG with minimal artifacts when encoded with `sharp`'s `smartSubsample` (Sharp YUV) or `nearLossless: true` + `effort: 6` + `alphaQuality: 90–100`.
     - Lossy AVIF excels on photos/gradients (20–30% smaller than WebP), but default `4:2:0` chroma subsampling can soften high-contrast line art or quantize anti-aliased alpha edges unless configured with `chromaSubsampling: "4:4:4"` and high `effort` (`6–9`).
   - **Empirical baseline (`bryllim/workout-guide` 302 exercises × 3 frames = 906 files, measured via GitHub API):**
     - 512×512 transparent PNGs: **34.2 KB avg** (`31.0 MB` for 906 files). Applying Google WebP's verified ~3× lossy-with-alpha compression ratio yields **~11 KB/frame** at `0.26 MP`.
     - 512×512 traced SVGs: **18.0 KB median / 27.9 KB avg / 60.8 KB p90 / 169.2 KB max** (`24.7 MB` uncompressed for 906 files). Tracing noisy multi-tone rasters yields fragmented Bezier paths and sliver polygons that can easily exceed raster WebP size on disk!
   - **Projected total payload (uncompressed in Git & Docker `.output/public`) across target resolutions:**

   | Format & Resolution (16:9) | Est. Avg Size / Frame | 450 ex × 1.5 frames (675) | 450 ex × 2 frames (900) | 600 ex × 2 frames (1,200) | Budget Fit (15–25 MB) & Retina Crispness |
   | --- | --- | --- | --- | --- | --- |
   | **WebP `640×360`** (lossy q80 + alpha, `effort: 6`) | ~6–11 KB | 4.1–7.4 MB | 5.4–9.9 MB | 7.2–13.2 MB | Easily under 15 MB; slightly soft on `~592 px` desktop gallery at 2× DPR |
   | **WebP `800×450`** (lossy q80–85 + alpha) | ~9–15 KB | 6.1–10.1 MB | 8.1–13.5 MB | 10.8–18.0 MB | **Sweet spot:** sharp (~1.35× desktop, 2× mobile), comfortably under 15–25 MB |
   | **AVIF `800×450`** (q55–65, `4:4:4`, `effort: 7`) | ~7–12 KB | 4.7–8.1 MB | 6.3–10.8 MB | 8.4–14.4 MB | Smallest raster footprint; verify line sharpness & alpha fringes in `#167` |
   | **WebP `960×540`** (lossy q80–85 + alpha) | ~12–21 KB | 8.1–14.2 MB | 10.8–18.9 MB | 14.4–25.2 MB | Crisp (~1.6× desktop Retina); hits 25 MB cap at 600 × 2 |
   | **Native Vector SVG** (Recraft V4 + SVGO, flat palette) | ~10–18 KB *(est.)* | 6.8–12.2 MB | 9.0–16.2 MB | 12.0–21.6 MB | Infinite DPI crispness; **must measure real SVGO byte counts in `#167`** |
   | **Traced SVG** (`vtracer` + SVGO on AI rasters) | ~18–28 KB *(empirical)* | 12.2–18.9 MB | 16.2–25.2 MB | 21.6–33.6 MB | High risk of exceeding 25 MB on complex gym equipment without strict path cap |
   | **Dual Light + Dark Rasters (`800×450` WebP × 2)** | ~18–30 KB / pair | 12.2–20.3 MB | 16.2–27.0 MB | 21.6–36.0 MB | Doubles disk/Docker payload; avoid unless catalog stays ≤400 exercises |

#### C. Programmatic / Rigged 2D SVG and 3D-to-2D Pipelines

7. **Claim:** A **3D-to-2D Blender pipeline** (`Blender` GPL-3.0 + `MakeHuman`/`MPFB2` CC0 base mesh + Freestyle/Grease Pencil toon shader) delivers the highest possible visual consistency, anatomical muscle accuracy, and cleanest `GPL-3.0-only` copyright posture—but fails OpenFit's practical authoring budget because posing 600–1,200 distinct exercise keyframes and modeling ~25–35 gym equipment pieces requires hundreds of hours of specialized 3D animation labor.  
   **Sources:** [MPFB2 / MakeHuman GitHub (`makehumancommunity/mpfb2`)](https://github.com/makehumancommunity/mpfb2) (GPLv3 addon code, **CC0** base meshes/rigs/textures), [Adobe Mixamo Terms / FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html).  
   **Support:** direct evidence (licenses) + engineering assessment (authoring effort).  
   **Confidence:** high.
   - **Strengths:** 100% deterministic camera, stroke weight, and proportions; exact 3D vertex groups allow assigning Tempo Violet directly to primary/secondary muscles with zero hallucination; renders cleanly to both SVG (Freestyle SVG Exporter / Grease Pencil) and transparent PNG/WebP; 100% human-authored copyrightable artwork with zero AI ToS strings.
   - **Blockers:**
     - Authoring 600–1,200 biomechanically accurate poses across power racks, cable crossovers, leg presses, GHD machines, kettlebells, resistance bands, medicine balls, and sleds is an art-team-scale effort, not a solo/scriptable pipeline.
     - **Adobe Mixamo trap:** While Adobe's terms permit distributing *flattened 2D renders/SVGs* made with Mixamo animations, they **prohibit redistributing raw 3D rigs/animation source files**—so Mixamo `.fbx`/`.blend` sources cannot be committed to OpenFit's open repo (breaking reproducibility), and Mixamo lacks strength-training equipment animations anyway.
   - **Best pragmatic use:** Optional **pose-reference scaffold** for tricky edge-case exercises (rendering a quick rough mannequin silhouette to pass as a pose reference into Gemini/OpenAI/FLUX.2).

8. **Claim:** A **programmatic 2D rigged SVG mannequin** (parametric joint coordinates + primitive limb shapes) achieves the smallest payload (`~2–5 KB/frame`, `<5 MB` total) and trivial CSS theming, but cannot convincingly depict 3/4 perspective depth, foreshortening, hand-equipment grips, or nuanced Tempo studio anatomy.  
   **Sources:** Engineering assessment against Tempo design system & `#167` movement variety (compound barbell, dumbbell isolation, cable pull, bodyweight static hold, cardio/stretch).  
   **Support:** interpretation.  
   **Confidence:** high.
   - 2D planar joint rigs inevitably degrade into clinical stick-figure diagrams on exercises with out-of-plane depth (barbell bench press, cable woodchoppers, Bulgarian split squats, Turkish get-ups). Ruled out as the primary pipeline.

#### D. Existing Open-Licensed Exercise Illustration Datasets (Primary-Source License Audit)

9. **Claim:** Only **one** genuinely open-licensed, `GPL-3.0-only`-compatible vector exercise illustration lineage exists at scale—**`everkinetic/data` (`CC-BY-SA-4.0`, 293 exercises)** and its modern expanded derivative **`bryllim/workout-guide` (`MIT` code / `CC-BY-SA-4.0` assets, 302 exercises × 3 frames)**—while all other major fitness illustration/media databases are either GPL-incompatible (`CC-BY-SA-3.0`), real-person photos, or proprietary commercial APIs.  
   **Sources:** Direct GitHub API inspection of [`everkinetic/data/LICENSE.md`](https://github.com/everkinetic/data/blob/master/LICENSE.md), [`bryllim/workout-guide/LICENSES.md`](https://github.com/bryllim/workout-guide/blob/main/LICENSES.md), [`yuhonas/free-exercise-db`](https://github.com/yuhonas/free-exercise-db), [`wger-project/wger`](https://github.com/wger-project/wger), [FSF GNU License List (`#ccbysa`)](https://www.gnu.org/licenses/license-list.html#ccbysa), [ExerciseDB](https://www.exercisedb.io/), and [MuscleWiki](https://musclewiki.com/).  
   **Support:** direct evidence.  
   **Confidence:** high.

   | Dataset / Source | Asset Type & Count | Verified Primary License | `GPL-3.0-only` Compatibility | Fit for OpenFit Catalog |
   | --- | --- | --- | --- | --- |
   | **`everkinetic/data`** | 293 exercises (PNG/SVG, `257 MB` raw repo) | **`CC-BY-SA-4.0`** | **Yes (one-way compatible with `GPL-3.0-only` per FSF)** | Incomplete (~150–300 short of target); legacy raw repo; ShareAlike applies to adapted art |
   | **`bryllim/workout-guide`** *(derived from Everkinetic)* | **302 exercises × 3 frames** = 906 transparent `512×512` SVGs (`24.7 MB`, avg `27.9 KB`) + PNGs (`31.0 MB`) | Code: `MIT`<br>Assets: **`CC-BY-SA-4.0`** | **Yes (one-way compatible with `GPL-3.0-only` per FSF)** | Best open-licensed control benchmark; **gaps**: 1:1 square framing, older silhouette aesthetic, traced SVG bloat, missing ~150–300 Olympic/kettlebell/cable/modern staples |
   | **`wger-project/wger`** | ~400+ mixed images across ~970+ exercises | Code: `AGPL-3.0`<br>Media: mixed **`CC-BY-SA-3.0`**, `CC-BY-SA-4.0`, `CC-BY-4.0` | **Incompatible for `CC-BY-SA-3.0` items** (FSF explicitly excludes CC-BY-SA 3.0 from GPLv3 compatibility) | Ruled out: heterogeneous styles (photos + sketches + Everkinetic) and `CC-BY-SA-3.0` licensing hazard |
   | **`yuhonas/free-exercise-db`** | 873 exercises, 1,746 JPEGs (`94.1 MB`) | **`Unlicense`** (Public Domain) | **Yes (compatible)** | Real-person gym photos — what OpenFit is explicitly replacing |
   | **ExerciseDB / MuscleWiki / WorkoutLabs** | Animated GIFs / videos / illustrations | **Proprietary / Commercial API** (free tiers strictly non-commercial / evaluation; no dataset redistribution) | **No (prohibited)** | Ruled out |

---

### 3. Light and Dark Mode Adaptability in OpenFit's Tempo Design System

10. **Claim:** Relying on external `<img src="...svg">` with internal CSS variables (`var(--primary)`), `currentColor`, `@media (prefers-color-scheme: dark)`, or `light-dark()` **will fail in OpenFit**, because `<img>` isolates SVGs from host page CSS, ignores `next-themes`'s manual `html.dark` toggle, and hits unfixed Safari/WebKit bugs (`WebKit #199134` / `#316640`).  
    **Sources:** [MDN SVG Integration / `<img>` Isolation](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_from_the_outside_in), WebKit Bugzilla `#199134` & `#316640`, [`apps/openfit/src/routes/__root.tsx`](../../apps/openfit/src/routes/__root.tsx) (`attribute="class"`), [`AGENTS.md`](../../AGENTS.md) (`mobile-safari` PR E2E lane).  
    **Support:** direct evidence.  
    **Confidence:** high.

    | Light/Dark Strategy | Works with `html.dark` Manual Toggle & iPhone WebKit? | Visual Fit on Tempo Light (`#ece7f5`) & Dark (`#211b2e`) | Payload & Runtime Tradeoffs |
    | --- | --- | --- | --- |
    | **1. External `<img src="...svg">` w/ CSS vars or `prefers-color-scheme`** | **No** (isolated DOM; broken in Safari/iOS; ignores manual toggle) | Broken in Dark mode or manual toggle | **Do not use.** |
    | **2. Inline `<svg>` with Tempo CSS tokens** (`var(--foreground)`, `var(--primary)`, `var(--muted-foreground)`) | **Yes — 100%** (Chromium, Firefox, Safari/iOS) | **Best possible:** ink & Tempo Violet shift natively (`#5937b4` → `#c9b4ff`), zero white boxes, crisp at any DPI | Requires dedicated `<ExerciseIllustration>` loader (fetch+cache sanitized inline SVG or lazy module) + `<img>` fallback for admin-uploaded rasters; watch DOM node count in long virtualized/paginated lists |
    | **3. Transparent WebP/AVIF (or static SVG via `<img>`) with Mode-Invariant Palette** | **Yes — 100%** (plain `<img>`, works identically with admin uploads) | **Very good if carefully calibrated:** mid-tone figure + crisp dark/light dual-edge outline + vibrant mid-violet accent (`~#7c5ce6`) maintaining ≥3:1 contrast on both `#ece7f5` and `#211b2e` | **1× payload** (no Light/Dark duplication); zero DOM overhead; subtle palette compromise vs pure `#5937b4`/`#c9b4ff` token shift (must validate visually in `#167`) |
    | **4. Soft Neutral Stage Card (baked backdrop WebP/AVIF)** | **Yes — 100%** | Clean framed illustration plate (`#ece7f5` light stage, optionally softened via `dark:brightness-90` + `dark:border-border`); zero alpha-fringing risk | **1× payload**; risk of feeling like a bright "light box" inside Dark mode modals unless toned/framed cleanly (must validate in `#167`) |
    | **5. Dual Light/Dark Static Files (`-light.svg` / `-dark.svg`) swapped by `.dark` CSS** | **Yes — 100%** (render both or swap via `useTheme` / Tailwind `dark:hidden` + `hidden dark:block`) | Exact Light & Dark Tempo palettes via plain `<img>` with zero inline SVG DOM cost | **2× file count & disk payload** (only viable if per-frame SVGs stay ≤10 KB so 2× stays under 25 MB; too heavy for rasters) |

    - **Practical architecture insight for `#167` / `#168`:** If Pipeline 1 (Native Vector SVG) wins `#167`, **Strategy 2 (inline `<svg>` with deterministic palette-to-CSS-variable rewriting)** gives Tempo-native Light & Dark perfection at **1× disk payload**! Note that for `40×40`/`48×48` library list thumbnails (only 20–50 visible per page), sanitized inline SVGs with ≤150–250 paths render smoothly in React 19—or can even be paired with tiny `96×96` raster thumbnails (`~1.5 KB` WebP each, `<0.9 MB` for 600 exercises!) if SVG path counts are high.

---

### 4. Copyright, Attribution, and Licensing Posture under `GPL-3.0-only`

11. **Claim:** Purely prompt-generated AI illustrations are **not copyrightable in the United States**, meaning OpenFit cannot enforce GPL-3.0 copyleft on raw AI pixels—but bundling uncopyrightable or separately licensed static artwork alongside OpenFit's `GPL-3.0-only` codebase is explicitly permitted under FSF's **mere aggregation** doctrine.  
    **Sources:** [U.S. Copyright Office — *Copyright and Artificial Intelligence, Part 2: Copyrightability* (Jan 29, 2025)](https://www.copyright.gov/ai/), [U.S. Copyright Office — *Copyright Registration Guidance: Works Containing Material Generated by AI* (88 FR 16190, Mar 16, 2023)](https://www.copyright.gov/ai/), [GNU GPL FAQ (`#MereAggregation`)](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation).  
    **Support:** direct evidence (primary legal guidance & FSF FAQ) + legal/policy application.  
    **Confidence:** high.
    - **Direct evidence (USCO Part 2, Jan 2025):** Prompts alone—no matter how detailed or iterative—do not confer human authorship over AI-generated expressive output. Copyright *does* attach to human-authored creative selection/arrangement (e.g., OpenFit's curated catalog compilation and metadata) and to human-authored expressive modifications/vector edits, strictly covering the human-authored portions.
    - **Direct evidence (GNU GPL FAQ `#MereAggregation`):** Distributing standalone media assets alongside GPL-3.0 software in the same repository or container image is a permitted aggregate as long as it does not restrict rights granted under the GPL for the covered program.

12. **Claim:** All four major hosted AI image APIs assign or disclaim ownership to paid API customers and allow commercial and open-source redistribution of outputs, **but all four include a bilateral contractual clause prohibiting use of outputs to train/develop competing AI models**—which would conflict with `GPL-3.0` Section 7 ("further restrictions") if OpenFit attempted to license those files *under* `GPL-3.0-only`.  
    **Sources:** [OpenAI Terms of Use & Business Terms](https://openai.com/policies/terms-of-use/), [Google Gemini API Additional Terms of Service](https://ai.google.dev/gemini-api/terms), [Recraft Terms of Service](https://www.recraft.ai/terms), [Black Forest Labs API Terms of Service](https://bfl.ai/legal/terms-of-service), [GNU GPLv3 Section 7](https://www.gnu.org/licenses/gpl-3.0.html).  
    **Support:** direct evidence (primary vendor ToS + GPLv3 text) + interpretation (interaction of bilateral API contracts with GPLv3 §7).  
    **Confidence:** high.

    | Provider (Paid API Tier) | Ownership / Rights to Output | Commercial & Open-Source Redistribution? | Provider Trains on API Inputs/Outputs? | Key Contractual Caveat |
    | --- | --- | --- | --- | --- |
    | **Recraft API** *(never Studio Free!)* | Recraft assigns copyright & full ownership to customer | **Yes** (private API assets; commercial & redistribution allowed) | API assets are private | Prohibits using outputs to train AI models/competing systems |
    | **OpenAI API** (Business/API Terms) | Customer owns Output; OpenAI assigns its rights | **Yes** | **No** (API data excluded from training by default) | Prohibits using Output to develop models competing with OpenAI |
    | **Google Gemini API** *(Paid Services tier!)* | Google claims no ownership over Generated Content | **Yes** | **No** on Paid tier (free tier allows Google training; EEA/UK/CH require Paid) | Prohibits developing competing models; **always-on SynthID + C2PA** |
    | **Black Forest Labs API** (`FLUX.2 pro/flex/max`) | Customer owns Output; BFL claims no ownership | **Yes** (API tiers; **`FLUX.2 [dev]` open weights are Non-Commercial — do not use**) | **Caution:** standard BFL API terms allow BFL to use inputs/outputs to improve/train models | Prohibits training/distilling competing models |
    | **Self-Hosted `FLUX.2 [klein] 4B`** (`Apache-2.0`) | No upstream API contract | **Yes — zero ToS restrictions** | N/A (local execution) | Pure AI output remains uncopyrightable in U.S., but zero contractual AI-training restriction |
    | **Blender + MPFB2 (`CC0`)** / **`bryllim/workout-guide` (`CC-BY-SA-4.0`)** | Human-authored (`CC0` / `CC-BY-SA-4.0`) | **Yes — 100% FLOSS** | N/A | `CC-BY-SA-4.0` is **one-way compatible with `GPL-3.0-only`** (per FSF); requires attribution (`ATTRIBUTION.md`) |

    - **Recommended Licensing & Provenance Hygiene for OpenFit:**
      1. Keep all application code, catalog JSON data, generation scripts, and prompt templates under **`GPL-3.0-only`**.
      2. **Never use free/consumer web tiers** (Recraft Studio Free vests ownership in Recraft and bars commercial use; Gemini Free tier trains on inputs; `FLUX.2 [dev]` is non-commercial). Always generate via a **paid API key** (or local Apache-2.0 weights).
      3. Add an explicit **`ASSETS-LICENSE.md`** (and copy into `apps/openfit/public/licenses/`, matching OpenFit's existing OFL font license pattern) declaring:
         - For **AI-generated assets**: clearly state the generation tool/model and date, avoid making a false `GPL-3.0-only` copyright claim over raw AI outputs, dedicate any human-authored post-processing/vector edits to **`CC0-1.0`** (or clearly note public-domain status + upstream provider ToS provenance), and keep the assets separated as an aggregate alongside the `GPL-3.0-only` app.
         - For **CC-BY-SA-4.0 assets** (if Everkinetic / `bryllim/workout-guide` is used or adapted): include full upstream attribution (`Everkinetic` / `Bryl Lim`) and `CC-BY-SA-4.0` license text, or apply the one-way `GPL-3.0-only` adapter conversion per CC-BY-SA 4.0 Section 3(b) & FSF guidance.

---

### 5. Concrete Recommendation Matrix for Visual Prototype Ticket `#167`

To resolve `#167` with concrete visual evidence rather than speculation, prototype these **top 3 pipelines** across the 5 representative movements specified in `#167` (compound barbell lift, dumbbell isolation, cable pull, bodyweight static hold, cardio/stretch) in both Tempo Light and Dark modes:

| Rank & Pipeline | Generation & Post-Processing Flow | Consistency & Anatomy | Light / Dark Tempo Treatment | Est. Bulk Cost (450–600 ex × 2 frames, 2× retry) | Est. Bundled Payload (900–1,200 frames) | What `#167` Must Validate |
| --- | --- | --- | --- | --- | --- | --- |
| **1. Recraft V4 Styles Vector → SVGO → Tokenized Inline SVG** | Create Tempo style (`POST /v1/styles` with 3–5 hand-tuned style sheet refs + `controls.colors`) → `recraftv4_vector` (`16:9`) → SVGO → deterministic hex-bucket-to-CSS-variable script | Strong style & flat-color lock via `style_id`; **medium risk** on 2-frame pose continuity & complex cable/rack anatomy (no Frame 1→2 edit) | **Native Tempo CSS tokens** (`--foreground`, `--primary`, `--muted-foreground`) via inline `<svg>` — automatic Light/Dark perfection | **$90–$120** (`V4 Styles Vector` @ $0.05/SVG) | **~9–22 MB** uncompressed (`~10–18 KB`/SVG est.; ~3–7 MB gzip) | (a) Actual post-SVGO byte size & path count on complex barbell/cable scenes; (b) 2-frame start/end visual continuity without multi-turn editing |
| **2. Gemini 3.1 Flash Image (or OpenAI GPT Image 2.5/2.6) Multi-Turn → `sharp` Transparent WebP (`800×450`)** | Lock 3–5 image Tempo style sheet → generate Frame 1 (`16:9`) → **multi-turn edit Frame 1 → Frame 2** → transparent alpha (native in OpenAI; clean chroma/bg-removal in Gemini) → `sharp` `800×450` WebP (`q82`, `smartSubsample`, `effort: 6`) + compare AVIF `4:4:4` | **Highest** pose, camera, equipment, and Frame 1↔Frame 2 continuity; strong biomechanics across cable stacks, racks, kettlebells | **Transparent mode-invariant Tempo palette** over `bg-muted` (`#ece7f5` / `#211b2e`) — test alongside **soft neutral stage card** in `#167` | **$31–$81** Gemini Batch (`$61–$161` std) or **$36–$72** OpenAI Batch (`$72–$144` std) | **~8–18 MB** WebP (`~7–14 MB` AVIF) — solidly inside 15–25 MB budget | (a) Contrast & visual polish of a single transparent asset in BOTH Light & Dark modes; (b) `800×450` sharpness on desktop Retina gallery & `40×40` circular crop |
| **3. `bryllim/workout-guide` (`CC-BY-SA-4.0`) Control Baseline** *(optional hybrid spot-check: Pipeline 2 Raster → `vtracer` + SVGO)* | Take 5 matching exercises from `bryllim/workout-guide` SVGs, re-color via CSS/palette remap & re-frame into 16:9 gallery + 48×48 thumbs | Locked Everkinetic silhouette style; **missing ~150–300 exercises** (requires AI gap-fill in matching style if expanded) | Inline `<svg>` token remap (or dual static SVG) | **$0** for 302 existing exercises (+ AI cost if filling ~150–300 gaps) | **~16–25 MB** for 600–900 traced frames (`27.9 KB` avg empirical) | Whether Tempo-branded AI art looks materially superior enough to justify custom generation vs. adapting Everkinetic's zero-cost `CC-BY-SA-4.0` set |

---

## Missing Evidence (To Measure Directly in `#167`)

- **Empirical Recraft V4 Vector SVG byte size & path complexity on gym equipment:** Recraft's docs confirm native editable SVG output, but actual per-file KB and `<path>` counts after SVGO on complex barbell/cable/rack scenes (versus simple flat icons) must be measured on real generated samples in `#167`.
- **Empirical `sharp` WebP vs. AVIF (`4:4:4`) byte size on OpenFit's chosen Tempo aesthetic:** Real byte sizes depend heavily on stroke complexity, shading gradients vs. flat fills, and alpha edge area; `#167` should encode the 5 prototype exercises across `640×360`, `800×450`, and `960×540` in both WebP and AVIF and record exact KB/frame.
- **Exact OpenAI GPT Image 2.6 effective token count per `1536×1024` transparent image:** OpenAI bills per image output token; exact per-image dollar cost at `medium` quality with 3–5 cached style references should be verified from the `usage` object during `#167` prototyping.
- **Visual acceptance of mode-invariant transparent rasters on Tempo Dark (`#211b2e`) vs. Light (`#ece7f5`):** Only side-by-side rendered screenshots inside OpenFit's actual Exercise Library and Exercise Detail modal in `#167` can confirm whether a single transparent raster looks crisp in both modes or whether tokenized inline SVG is decisively better.

---

## Sources

### Kept (Primary / Authoritative)

- **OpenFit Codebase** — [`apps/openfit/src/styles/globals.css`](../../apps/openfit/src/styles/globals.css), [`apps/openfit/src/routes/__root.tsx`](../../apps/openfit/src/routes/__root.tsx), [`apps/openfit/db/seed.ts`](../../apps/openfit/db/seed.ts), [`apps/openfit/Dockerfile`](../../apps/openfit/Dockerfile), [`apps/openfit/src/components/exercises/ExerciseRow.tsx`](../../apps/openfit/src/components/exercises/ExerciseRow.tsx), [`apps/openfit/src/components/exercises/ExerciseDetailModal.tsx`](../../apps/openfit/src/components/exercises/ExerciseDetailModal.tsx), [`apps/openfit/src/components/exercises/AutocompleteExercise.tsx`](../../apps/openfit/src/components/exercises/AutocompleteExercise.tsx), [`apps/openfit/src/components/exercises/ReplaceExerciseModal.tsx`](../../apps/openfit/src/components/exercises/ReplaceExerciseModal.tsx), [`apps/openfit/src/components/admin/ExerciseFormModal.tsx`](../../apps/openfit/src/components/admin/ExerciseFormModal.tsx), installed `@unpic/core@1.0.3` & `@unpic/react@1.0.2`.
- **Recraft Official API Docs, Pricing & Terms** — `https://www.recraft.ai/docs`, `https://www.recraft.ai/terms` (API unit pricing, `POST /v1/styles` `style_id`, `recraftv4_vector` / `recraftv4_1_vector`, `controls.colors`, API ownership assignment & AI training restriction).
- **Google Gemini API Docs, Pricing & Additional Terms** — `https://ai.google.dev/gemini-api/docs/image-generation`, `https://ai.google.dev/gemini-api/docs/pricing`, `https://ai.google.dev/gemini-api/terms` (Gemini 3.1 Flash Image / Nano Banana 2 pricing, 50% Batch discount, Context Caching, multi-reference up to 14 images, `previous_interaction_id`, SynthID/C2PA, ownership & competing-model restriction, `gemini-2.5-flash-image` deprecation).
- **OpenAI Image Generation API Docs, Pricing & Terms** — `https://platform.openai.com/docs/guides/image-generation`, `https://openai.com/api/pricing`, `https://openai.com/policies/terms-of-use/` (`gpt-image-1.x` deprecation, `gpt-image-2.5`/`2.6` token pricing & prompt caching, `background: "transparent"`, `input_fidelity`, up to 16 reference images, Batch API 50% discount, Output ownership & competing-model clause).
- **Black Forest Labs Docs, Pricing & Terms** — `https://docs.bfl.ai/`, `https://bfl.ai/legal/terms-of-service` (FLUX.2 per-MP pricing, multi-reference editing, `FLUX.2 [klein] 4B` Apache-2.0 vs `FLUX.2 [dev]` Non-Commercial, API output ownership & data-training terms).
- **U.S. Copyright Office** — *Copyright and Artificial Intelligence, Part 2: Copyrightability* (January 29, 2025) & *Copyright Registration Guidance: Works Containing Material Generated by AI* (88 FR 16190, March 16, 2023), `https://www.copyright.gov/ai/`.
- **Free Software Foundation (FSF) / GNU Project** — [GNU GPLv3 Full Text (Section 7)](https://www.gnu.org/licenses/gpl-3.0.html), [GNU GPL FAQ (`#MereAggregation`)](https://www.gnu.org/licenses/gpl-faq.html#MereAggregation), [GNU License List (`#ccbysa`, `#CC0`, `#ccby`)](https://www.gnu.org/licenses/license-list.html).
- **Open Exercise & Tooling GitHub Repositories (inspected via GitHub API)** — `https://github.com/everkinetic/data` (`CC-BY-SA-4.0`, 293 exercises), `https://github.com/bryllim/workout-guide` (`MIT` code / `CC-BY-SA-4.0` assets, 906 SVGs / `24.7 MB` + 906 PNGs / `31.0 MB`), `https://github.com/yuhonas/free-exercise-db` (`Unlicense`, 1,746 JPEGs / `94.1 MB`), `https://github.com/wger-project/wger` (`AGPL-3.0` + mixed CC-BY-SA 3.0/4.0), `https://github.com/visioncortex/vtracer` (`MIT`), `https://github.com/svg/svgo` (`MIT`), `https://github.com/makehumancommunity/mpfb2` (GPLv3 code / `CC0` meshes).
- **Web Platform & Image Codec Primary Docs** — [Google WebP Compression Study](https://developers.google.com/speed/webp), [`sharp` Output API](https://sharp.pixelplumbing.com/api-output), [Can I Use — WebP & AVIF](https://caniuse.com/avif), [MDN SVG Integration](https://developer.mozilla.org/en-US/docs/Web/SVG), WebKit Bugzilla `#199134` & `#316640`, [Jake Archibald — AVIF Analysis](https://jakearchibald.com/2020/avif-has-landed/).
- **Commercial Fitness APIs & Mixamo Terms** — [Adobe Mixamo FAQ / Terms](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html), [ExerciseDB](https://www.exercisedb.io/), [MuscleWiki](https://musclewiki.com/).

### Rejected / Deprioritized

- **Secondary AI pricing aggregator blogs** (`costgoat.com`, `toolcolumn.com`, `apiyi.com`, `familypro.io`) — used only as cross-checks; superseded by official provider documentation pages and flagged in Missing Evidence where exact live token counts must be measured in `#167`.
- **Third-party scrapes / unofficial mirrors of ExerciseDB and MuscleWiki** — rejected due to upstream proprietary commercial licenses prohibiting open-source redistribution.

---

## Next Steps

1. **In prototype ticket `#167`:** Generate 5 representative exercises (compound barbell lift, dumbbell isolation, cable pull, bodyweight static hold, cardio/stretch) across **Pipeline 1 (Recraft V4 Styles Vector + SVGO + Tempo token remap)**, **Pipeline 2 (Gemini 3.1 Flash Image / OpenAI GPT Image multi-turn Frame 1→2 → `sharp` 800×450 transparent WebP & AVIF)**, and **Pipeline 3 (`bryllim/workout-guide` control)**, and render all three inside OpenFit's real Exercise Library (`40×40`/`48×48`) and Exercise Detail (`16:9`) views across both Tempo Light and Dark modes (verifying Safari/WebKit as well as Chromium).
2. **In static packaging ticket `#168`:** Decide component rendering (`<ExerciseIllustration>` inline SVG loader vs. native `<img>`/`<picture>`, replacing `@unpic/react`'s no-op pass-through for local assets), enforce CI asset-size guardrails (`≤25 MB` total, per-file byte ceiling), and add `ASSETS-LICENSE.md` + `apps/openfit/public/licenses/` provenance records aligned with `GPL-3.0-only`.
