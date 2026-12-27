# Tempo Profile evidence

Implements [#90](https://github.com/soodoh/openfit/issues/90), following the approved [Sections, named gym row menu and Choose file](https://github.com/soodoh/openfit/issues/73#issuecomment-7450615923) decision and the [implementation handoff](https://github.com/soodoh/openfit/issues/77#issuecomment-7451404633). No rollout switch, route, permission, API contract or database migration changed. Profile still opens from the Account menu.

## What changed

- **Sections:** Profile is one overlay, a near-full-height sheet on phones and a wide centered dialog from 640px. It opens on Settings. **Settings, Equipment and Data** are tabs in a labeled top row on phones and a left rail (vertical arrow keys) on wider screens. Each section scrolls on its own, below the header and above any form footer. All three stay mounted while browsing, so a section keeps its state when you leave and return.
- **Settings:** **Workout defaults** groups the default repetition and weight units; **Appearance** is a Light/Dark/System radio group. The draft overlays the saved profile, so switching sections or a profile refresh (for example after setting a default gym) keeps it. While it is unsaved, the Settings tab reads “Settings, unsaved changes” and shows a dot, and other sections show “Settings has unsaved changes” with **Review settings**. Escape and backdrop presses do nothing while the draft is dirty; **Cancel**, or the corner **Cancel edits**, discards it and closes. **Save settings** is enabled only for a changed draft, applies the theme after a successful save, and closes Profile with focus on Account. A failed save keeps the draft and shows the error inline.
- **Gyms:** Equipment → Gyms puts **Add gym** first. Each row names the gym, its equipment count and a **Default** badge. A 44px **Actions for _gym_** menu offers **Edit gym**, **Set as default** (only for other gyms) and **Delete gym**. Add, Edit and Delete replace the browsing content in the same dialog, retitled “Add gym”, “Edit gym” or “Delete _gym_?”, with no stacked modal. The form keeps the name field and the searchable in-form equipment picker; Cancel and the primary action sit in the footer. Save returns to the list with focus on the saved or new row’s actions. Cancel, Escape on a clean form, or Cancel edits on a dirty one returns focus to the initiating row or Add gym; Escape and backdrop presses keep a dirty draft. Deletion is a separate named confirmation stating that the gym and its equipment list are permanently removed (and noting a default gym), with a solid **Delete gym** only for the final commit. The last-gym guard explains that another gym must be added first, offers **Back to gyms** and **Add gym**, and has no delete button. After deletion focus moves to the next remaining row (or the previous, or Add gym). Default, save and delete failures appear inline without leaving the current context.
- **Data:** **Export data** and **Import data** are separate panels, side by side from 1024px and stacked below. Export JSON (“workouts, routines, custom exercises and gym configurations”) and Export CSV (“workout history … for spreadsheets”) are outlined buttons described by their contents. **Choose file** opens the existing picker, and choosing a file still starts the import. Before a file is chosen, Import lists the supported formats (OpenFit JSON; OpenFit, Strong or Hevy CSV) and states that files can be up to 50 MB (the `MAX_IMPORT_CONTENT_BYTES` limit, story 33 of #78), imports add records, unmatched exercises become custom exercises, and gyms and profile settings (including body weight) in a JSON export aren’t restored. Each panel announces its own pending, result (download filename; import counts) and error in place. Buttons stay focused and `aria-disabled` while an operation runs; an error offers **Retry _format_ export** or **Retry importing _file_**, and Choose file stays available. Toasts for these operations were removed so results are not announced twice.
- **Data refresh:** gym create, update and delete now resolve after the gym list has refreshed, so focus can land on the new or remaining row. Deletion also refreshes the profile, whose default gym the database clears.
- **Removed:** `GymCard`, `GymMenu`, `GymFormModal` and `DeleteGymModal` (Profile was their only caller) and the old hook-level settings test. Their historical screenshots were retired by [#92](https://github.com/soodoh/openfit/issues/92).

## Visual baselines

New references, with no earlier Profile assertions to replace:

- [390px phone](../e2e/visual/__screenshots__/chromium-phone-390/profile.spec.ts/) `profile-settings-draft-light.png`: the sheet on Settings with a Dark appearance draft, still in Light, the tab marked unsaved.
- [1280px desktop](../e2e/visual/__screenshots__/chromium-desktop-1280/profile.spec.ts/) `profile-equipment-dark.png` and `profile-data-dark.png`: the left rail with two gyms (one default), then the side-by-side Export and Import panels.

The fixture registers its own user, creates units, equipment and two gyms, stores the palette, fixes the clock, and removes the user, gyms and lookups afterward.

```sh
apps/openfit/scripts/visual-test.sh app --repeat 2 profile.spec.ts
# Intentionally refresh only the Profile references:
apps/openfit/scripts/visual-test.sh app --update profile.spec.ts
```

## Behavior checks

- `e2e/tests/profile.spec.ts` registers a new user per journey, in Chromium and mobile WebKit:
  - Settings: a kg and Dark draft survives switching to Equipment, Escape and a backdrop press; the theme stays Light until Save, then is Dark, focus returns to Account and the values persist after reload.
  - Gyms: empty state; Add gym with focus on the new row; the last-gym guard; Set as default and its badge; Edit gym in the one dialog with focus return; named deletion of the default gym, focus on the remaining row and the cleared default; Escape closes Profile to Account.
  - Data: export descriptions, a real JSON download with its filename reported inline, an invalid CSV error with retry, then a Strong-format CSV import with its counts.
  - At 1024px with touch: the section tabs, Add gym, both row action triggers, the menu items and the three Data actions are at least 44 × 44 CSS px, hit at their center and edge midpoints, and don’t overlap.
- `shared-controls.spec.ts` and `shell.spec.ts` now address the dialog as “Profile” and the gym form as “Add gym”. The wide-touch tab check expects the rail’s stacked order instead of one row.
- Vitest covers Profile (sections, draft marking and retention, Save/Cancel, failed save, refresh retention, gym list/menu, edit/add validation and focus, failed save, delete confirmation, failure and focus, last-gym guard, empty, loading and default failure), the Data panel (descriptions, pending, results, failures, retries and focus) and the refresh-before-resolve gym mutation contract.

```sh
bun run lint
bun run test:coverage
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-90 --port 3114
apps/openfit/scripts/e2e-pr.sh --image openfit:e2e-90 --port 3114 -- --project=chromium --project=mobile-safari --retries=0 profile.spec.ts shared-controls.spec.ts shell.spec.ts
apps/openfit/scripts/visual-test.sh app --repeat 2
apps/openfit/scripts/visual-test.sh components
```

The image was built from this branch and tagged `openfit:e2e-90`, so it doesn't share the default tag with other local runs. The PR runner's sign-up endpoint is rate limited; the Profile journeys wait for the server's `x-retry-after` window (at most three times) instead of failing.

Local results:

- Lint and typecheck passed.
- Vitest passed 1,306 tests, and `test:coverage` met all thresholds (96.95% statements, 90.19% branches).
- PR E2E passed 93 cases with four existing fixture-dependent skips.
- `profile`, `shared-controls` and `shell` passed 25 of 25 in Chromium and mobile WebKit.
- The app visual suite matched every reference on two repeats (28 passed).
- The component suite matched six of seven references. The Dark foundations specimen showed the [previously documented](tempo-shared-controls.md#visual-evidence) ARM-emulation difference; this slice changes no component, token or style it captures.

The new references were generated in the pinned Linux/amd64 visual image under local ARM emulation and reviewed by eye. Compare them on native Linux/amd64 in CI.

## Known limits

- Mobile WebKit emulation covers the sheet, overlays, focus return and touch targets, not a physical device. On a physical iPhone, open Profile → Equipment → Add gym with the software keyboard up and check that Cancel and Add gym stay reachable above the keyboard and home indicator in portrait and landscape. Also check that Choose file opens the system picker and its result appears inline.
- Save settings closes Profile, as before. The Account menu’s quick Appearance choices still apply immediately; only the Profile draft waits for Save.
- The importer is unchanged: JSON imports still skip gyms, and the panel says so.
