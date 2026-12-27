# Exercise catalog curation manifest

The proposed list of built-in exercises for OpenFit, from [Produce the Exercise catalog curation manifest](https://github.com/soodoh/openfit/issues/354). It applies the [curation rules](https://github.com/soodoh/openfit/issues/166#issuecomment-8060253640) and [taxonomies](https://github.com/soodoh/openfit/issues/165#issuecomment-7661374755).

**463 exercises.** 320 take their content from a legacy exercise and 143 are new.

| Discipline                        | Exercises | Guide range |
| --------------------------------- | --------: | ----------: |
| Strength / hypertrophy            |       208 |     200–220 |
| Bodyweight, calisthenics, core    |       102 |       50–60 |
| Powerlifting                      |        16 |       15–20 |
| Olympic lifting                   |        21 |       18–22 |
| Kettlebell, functional, strongman |        37 |       35–40 |
| Plyometrics                       |        16 |       15–20 |
| Cardio / conditioning             |        22 |       15–18 |
| Mobility                          |        41 |       35–40 |

| The 873 legacy exercises                     | Rows |
| -------------------------------------------- | ---: |
| Kept as they are (name, category, equipment) |   72 |
| Fixed                                        |  248 |
| Folded into another exercise                 |  287 |
| Removed                                      |  266 |

## Read these

- [exercises.md](exercises.md): every exercise with key, category, equipment, aliases and sources
- [legacy.md](legacy.md): what happened to each legacy exercise
- [gap-check.md](gap-check.md): what was added and rejected, named exceptions, equipment choices
- [thin-evidence.md](thin-evidence.md): 67 exercises kept with little benchmark support

## Changing the manifest

Edit `catalog.txt` (exercises) or `removed.txt` (dropped legacy rows), then run `bun build.ts`. A new exercise also needs a line in `evidence.json`. The build fails on naming or alias rule breaks, unknown equipment or categories, and any legacy exercise without exactly one disposition. `exercises.json` and `legacy.json` are the machine-readable output.
