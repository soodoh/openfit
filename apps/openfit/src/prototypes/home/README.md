# OpenFit home study · throwaway prototype

For [Redesign the landing page and authenticated dashboard](https://github.com/soodoh/openfit/issues/68): Which guest entry and signed-in information hierarchy make OpenFit easiest to understand and fastest to use at the gym?

From the prototype checkout, with the repo dependencies installed:

```sh
bun apps/openfit/src/prototypes/home/serve.ts
```

Open [the prototype](http://127.0.0.1:4188/). Use the bottom arrows (or ←/→) to compare, and the View and Theme controls to preview the same variant in different states. On phones, open those controls using the sliders icon. Guest and Dashboard can be picked separately.

| Variant                                                              | Guest                                                  | Signed-in                                                                                                             |
| -------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| [A · Lift first](http://127.0.0.1:4188/?variant=A&view=guest)        | Concise pitch beside one logging preview               | Full-width workout launchpad, then recent workouts; analytics below on mobile and alongside recent on desktop         |
| [B · Training journal](http://127.0.0.1:4188/?variant=B&view=guest)  | Centered pitch, then a Plan → Log → Review walkthrough | Compact workout actions above an activity timeline; progress after the timeline on mobile and alongside it on desktop |
| [C · Progress overview](http://127.0.0.1:4188/?variant=C&view=guest) | Progress-led hero with a labeled example chart         | Compact workout actions above headline metrics and analytics; recent workouts after these on mobile                   |

Review at phone and desktop widths. Try opening a recent session, starting a scheduled or new workout, and using the sticky Resume workout action after looking around. Preview **Active workout**, **Nothing scheduled**, **First workout**, **Checking session**, and both themes so the layout isn't chosen from sample data alone. Mobile focus and desktop controls follow the prior Tempo decisions.

Nothing authenticates or writes data. The public landing is proposed (today's guest root redirects to `/signin`), and the local server mirrors `/` separately so both auth states can be reviewed without changing production routes. Login, Exercises, Logs, Routines, Profile, and workout logging are only handoff previews. The Login flow still owns Provider status, Registration policy and First-user bootstrap. Chart marks are placeholders: the progress charts ticket owns styling and interaction details. The gallery controls are not product UI.
