# Tempo · Routines study (throwaway prototype)

For [Redesign the Routines library and routine builder](https://github.com/soodoh/openfit/issues/70): what helps people start the right workout day quickly and keep their place while editing several days on a phone?

From the prototype checkout, run:

```sh
python3 -m http.server 4191 --bind 127.0.0.1 --directory apps/openfit/src/prototypes/tempo-routines
```

Open [the Routines study](http://127.0.0.1:4191/routines/). The bottom arrows or ←/→ switch variants; the switcher follows you into the builder. Edits and the active workout sample carry across variants until reload or reset. Theme defaults to System.

| Variant                                                      | Library                                                                                                         | Builder                                                                                                                                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [A · Cards](http://127.0.0.1:4191/routines/?variant=A)       | Compact cards lead with the name, short description and day count. Open the overview to choose and start a day. | Fixed day picker and one editor pane. A dedicated Reorder exercises mode; Add exercise after the exercise groups.                                                            |
| [B · Quick start](http://127.0.0.1:4191/routines/?variant=B) | Routine panels show actual day names, schedule and separate Start buttons. Build routine is distinct.           | Editing-only day rail on desktop and All days return on phones. Floating drag preview and live list shifts. Inline routine and day details, with direct, confirmed deletion. |
| [C · Day stack](http://127.0.0.1:4191/routines/?variant=C)   | Compact list, one routine per row.                                                                              | Open a day inline among its neighbors, keeping one day expanded. Move group commands live with the group’s other actions instead of using a page-wide mode.                  |

Try this at phone width and then on desktop:

1. Find **Strength foundations** and start **Lower body · Squat focus** without starting the wrong day. Another Start is now blocked; use the shell’s Resume workout button to clear the simulation. In **B**, Start only appears in the library.
2. Open the same day in the builder. Expand **Barbell back squat** and change the first weight. In **B**, drag that set by its grip, then drag the whole squat group by its own grip. The dragged item floats, nearby items shift into the open slot, and expanded groups drag as a compact header. Tap a grip or activate it with the keyboard to choose a position without dragging. **A** and **C** retain the original comparator controls.
3. Open **Upper body · Shoulders + back** and return to Squat focus. Check whether you can tell which day you’re editing and find your open group. Find Delete set group, cancel it once, then confirm it. Try **Next block draft** for the empty-day state.
4. In **B**, use the pencils beside the routine name, description, and day name to edit in place. Click away to apply, or press Enter for names (Ctrl/⌘+Enter for the description); Escape cancels just that field. Toggle weekdays directly in the day view. **Delete routine** and **Delete day** still ask for confirmation.

Standalone `/routines/` replica keeps the comparison deterministic (same four sample routines, no sign-in, DB, real mutations, or production route changes), while showing the approved Tempo shell and local type and color tokens. Start and Resume exercise action placement only; there is no logging screen here. In **B**, drag within the current list, or activate a grip and choose an exact position without dragging. **A** and **C** expose the same existing ordering operations through a mode or menu commands. The other shared builder actions and full exercise picker are not modeled; the decision must preserve them. No production Tailwind/Radix components, app routes or API contracts are changed. Keep this branch out of main.
