# Tempo · Exercises study (throwaway prototype)

For [Redesign the Exercises browser and exercise dialogs](https://github.com/soodoh/openfit/issues/71): what lets a guest find the right movement and a signed-in user get to their history or custom exercises without crowding the browser?

From this prototype checkout, run:

```sh
python3 -m http.server 4192 --bind 127.0.0.1 --directory apps/openfit/src/prototypes/tempo-exercises
```

Open [the Exercises study](http://127.0.0.1:4192/exercises/). Switch with the bottom arrows or ←/→. Use the gear on that bar for Guest vs. Signed in and Light/Dark/System. Filters, search and sample edits carry across variants; sample edits reset on reload. The URL retains variant, persona and theme.

| Variant                                                        | Browse                                                                                                               | Detail and history                                                                                      | Custom exercise                                                                                                |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [A · Gallery](http://127.0.0.1:4192/exercises/?variant=A)      | Large image cards, filters across the top on wide screens and in a short sheet on phones.                            | Open a card to Overview, then use the History tab.                                                      | Prominent New exercise in the header; visible Edit and Delete in details; every form field visible.            |
| [B · Quick scan](http://127.0.0.1:4192/exercises/?variant=B)   | Compact thumbnail rows; always-visible filter rail on desktop, counted filter sheet on phones.                       | Tap the row for Overview or its separate History action to go straight to the same modal’s History tab. | Outlined header action, visible Edit and Delete, and an optional-details disclosure in the form.               |
| [C · Muscle index](http://127.0.0.1:4192/exercises/?variant=C) | Browse with primary-muscle shortcuts and grouped results. The same filter sheet exposes the complete set of filters. | One scroller, with Overview and History shortcuts that jump inside the detail modal.                    | New exercise by the result count; Edit and Delete under the exercise actions menu; an explicitly grouped form. |

Try at phone width and on desktop:

1. Find **Barbell bench press** by name and again by combining **Chest** and **Barbell**. On the phone, apply and remove a filter and recover from no matches without losing your search term. As [a guest](http://127.0.0.1:4192/exercises/?as=guest), detail still works; signed-in chrome, gym filter, History and custom actions are absent.
2. As signed in, open **Barbell bench press** history. Expand **Session estimates** and find Mar 12 (no estimate) and Mar 27 (PR). Compare how easy it is to get into History and back to Overview. **Barbell back squat** has one estimate, **Push-up** has unweighted history, and **Lat pulldown** has no history.
3. Find **New exercise**. Submit an empty draft, then fill the required fields, add a step and create it. Open **Half-kneeling landmine press** and try Edit and Delete (cancel once). On phones, note what stays reachable while the form scrolls.

The approved Tempo colors, Plus Jakarta Sans, shell patterns, and [Signal chart decision](https://github.com/soodoh/openfit/issues/69#issuecomment-7449058027) are held fixed. The standalone `/exercises/` replica makes the guest/signed-in comparison repeatable without seeding a database or changing the existing route. The layout uses mock catalog entries and decorative sample artwork, and simulates only the browser and dialogs. No real sign-in, pagination, server loading, API calls, or mutations. App features, permissions and data contracts are unchanged. Keep this branch out of main.
