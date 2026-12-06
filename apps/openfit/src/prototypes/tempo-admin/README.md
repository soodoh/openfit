# Tempo · Admin study (throwaway prototype)

For [Redesign Admin tables and lookup editors](https://github.com/soodoh/openfit/issues/75): how should Admin compare records and expose row actions at desktop and touch widths?

From this checkout, run:

```sh
bun apps/openfit/src/prototypes/tempo-admin/serve.mjs
```

| Layout                                                    | How it works                                                                                                                                                                  |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [A · Ledger](http://127.0.0.1:4198/admin?variant=A)       | A compact table on desktop, a flat list with wrapped metadata on phones. Edit is always visible; Delete lives under the row’s More actions button. Users have only Edit role. |
| [B · Record cards](http://127.0.0.1:4198/admin?variant=B) | A grid of labeled cards on desktop, stacked cards on phones. Edit and Delete are both visible in each card’s action strip.                                                    |
| [C · Inspector](http://127.0.0.1:4198/admin?variant=C)    | A selectable index beside a record detail panel; the index stacks above detail on phones. The action strip belongs to the selected record.                                    |

1. At desktop width, compare levels and equipment across exercises. Use the [390px phone preview](http://127.0.0.1:4198/phone?variant=A) to compare the long Bulgarian split squat name and its metadata in each design. Open Users and find the long email without scrolling sideways.
2. Open **Shared Entities → Equipment**. Find **Adjustable Bench**, edit its name, then open Delete and cancel. Try the same at phone width to compare the short bottom sheet with the desktop dialog.
3. Choose **Save/delete error** in the studio bar. A failed edit retains the draft; a failed deletion keeps the target visible and offers Close. The studio also includes loading, empty, no-match (via search), and load-failure states.

The floating controls compare layouts and select Light/Dark/System; left/right keys also cycle layouts outside fields and overlays. Query parameters carry preview selection only. Fixture edits reset on reload. Exercise create/edit shows the existing entry point, not a new exercise form. This study runs at the familiar route path but in a loopback-only server: no auth checks are changed, no real Admin data is requested, and nothing is written to a database or sent to an API. The app shell is presentational in the specimen.

Uses the [Tempo tokens](https://github.com/soodoh/openfit/issues/64#issuecomment-7447335689) and [primitive contract](https://github.com/soodoh/openfit/issues/66#issuecomment-7447484246). This branch is not for merging.
