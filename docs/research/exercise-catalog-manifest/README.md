# Exercise catalog curation manifest

The proposed list of built-in exercises for OpenFit, from [Produce the Exercise catalog curation manifest](https://github.com/soodoh/openfit/issues/354). It starts from the [curation rules](https://github.com/soodoh/openfit/issues/166#issuecomment-8060253640) and [taxonomies](https://github.com/soodoh/openfit/issues/165#issuecomment-7661374755), widened after the maintainer's review of the first draft.

**978 exercises.** 410 take their content from a legacy exercise and 568 are new.

| Discipline                        | Exercises | Original guide range |
| --------------------------------- | --------: | -------------------: |
| Strength / hypertrophy            |       341 |              200–220 |
| Bodyweight, calisthenics, core    |       204 |                50–60 |
| Powerlifting                      |        20 |                15–20 |
| Olympic lifting                   |        35 |                18–22 |
| Kettlebell, functional, strongman |        65 |                35–40 |
| Plyometrics                       |        28 |                15–20 |
| Cardio / conditioning             |        95 |                15–18 |
| Mobility                          |        86 |                35–40 |
| Sports and classes                |       104 |                 none |

| The 873 legacy exercises                     | Rows |
| -------------------------------------------- | ---: |
| Kept as they are (name, category, equipment) |   85 |
| Fixed                                        |  325 |
| Folded into another exercise                 |  263 |
| Removed                                      |  200 |

## What gets in

The maintainer prefers a few extra exercises to a missing popular one, with other apps as the baseline. An exercise is in if any of these is true:

- Hevy or Strong ships it as its own exercise.
- A sampled published program uses it.
- Two other sources list it, and at least one is a training app or plan rather than an encyclopedia.
- It is a sport or class that at least one activity platform lists.
- It has a written reason in `exceptions.txt`, or the audit named it as a missing staple.

Still left out: partner exercises, chain and board add-ons, and second entries for the same movement with comparable loads (those become aliases).

## Read these

- [exercises.md](exercises.md): every exercise with key, category, equipment, aliases, load type and sources
- [watch-types.md](watch-types.md): the Apple and Android workout type for 187 exercises, and where each incoming type lands
- [legacy.md](legacy.md): what happened to each legacy exercise
- [gap-check.md](gap-check.md): what was added and rejected, exceptions to the locked rules, equipment choices
- [thin-evidence.md](thin-evidence.md): exercises kept for a written reason, not on evidence

## Fields added since the first draft

- **`loadType`**: `external` or `assisted`. `bodyweightCandidate` marks exercises that lift the whole body or part of it, for [Count body weight in volume](https://github.com/soodoh/openfit/issues/372).
- **`watch`**: the matching Apple HealthKit and Android Health Connect types.
- **`trainingTypeOf`**: for example, Tempo Run is a training type of Running. It can share the parent's illustration.
- **`illustrationPriority`**: the order to generate pictures in if credits run short. 1 (514): used by Hevy, Strong or a program. 2 (332): the rest. 3 (132): sports, classes and training types.

## Changing the manifest

Edit the `.txt` files, then run `bun build.ts`. A new exercise also needs a line in `evidence.json`. The build fails on broken naming or alias rules, unknown equipment or categories, a legacy exercise without exactly one disposition, an exercise with neither evidence nor a reason, and a watch type that has no exercise. `exercises.json` and `legacy.json` are the machine-readable output. The counts in this file and in `gap-check.md` are typed by hand.
