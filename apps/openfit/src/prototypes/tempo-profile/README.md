# Tempo · Profile study (throwaway prototype)

For [Redesign Profile, Gyms, and data portability](https://github.com/soodoh/openfit/issues/73): how much should people see at once, and how should they move between browsing settings and editing a gym?

From this checkout, run:

```sh
python3 -m http.server 4196 --bind 127.0.0.1 --directory apps/openfit/src/prototypes/tempo-profile
```

| Layout                                             | Phone                                                                                     | Desktop                                                                                      |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [A · Long sheet](http://127.0.0.1:4196/?variant=A) | One scrolling sheet: settings, gyms, then data                                            | One scrolling dialog in the same order                                                       |
| [B · Sections](http://127.0.0.1:4196/?variant=B)   | Near-full-height sheet with Settings, Equipment, and Data always reachable on the top row | Wide centered dialog with a left rail, side-by-side units, and separate import/export panels |
| [C · Directory](http://127.0.0.1:4196/?variant=C)  | Overview leads to focused section screens                                                 | Compact dialog with the same drill-in flow                                                   |

Try at 320–390px and on desktop. The floating bar switches layouts and previews either palette; arrows work outside fields. Reload to restore the fixtures.

1. Change the default weight unit and choose an appearance. Try Escape before saving, then explicitly save or cancel.
2. Under **Equipment → Gyms**, use the row actions to edit a gym, change its equipment, and return to the same row. Try an empty Add gym form. Delete one gym, then see the blocked state for deleting the last one.
3. Under **Data**, compare JSON vs. CSV exports; import `invalid.csv` and then one of the valid samples. Check where each operation's status appears.

Profile has no route of its own. This standalone copy anchors the modal to a signed-in Dashboard specimen without connecting to a live account or requiring seeded data. It follows the [shell decision](https://github.com/soodoh/openfit/issues/63#issuecomment-7447386552), [primitive contract](https://github.com/soodoh/openfit/issues/66#issuecomment-7447484246), and [Tempo tokens](https://github.com/soodoh/openfit/issues/64#issuecomment-7447335689). No uploads, downloads, auth, API calls, or persistent edits. Layout and preview palette are encoded in the URL. This branch is not intended to merge.

The current JSON exporter includes gyms, but the importer does not restore them. The sample explains that asymmetry rather than asking the redesign to change it.
