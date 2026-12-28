# Exercise catalog files

The Exercise catalog is written as one JSON file per exercise in `db/catalog/exercises/`, plus the shared equipment, muscles, categories and units in `db/catalog/lookups.ts`. `scripts/build-catalog.ts` checks them and combines them into `db/catalog/catalog.generated.json`, the file that seeding will use. The app does not read it yet.

The combined file is not committed, so content written in parallel doesn't conflict. `dev`, `build`, `typecheck`, the unit and visual tests, `db:init` and `db:seed` all build it first.

## Commands

Run these in `apps/openfit`:

```bash
bunx vitest run --project unit-node db/catalog   # run the checks, as CI's unit tests do
bun run catalog:build                            # check and build the combined file
bun scripts/build-catalog.ts --tables            # print Markdown tables to read and approve
```

The test run also prints which exercises still need instructions.

## An exercise file

The file is named after its key, such as `exercises/pull-up.json`:

```json
{
	"catalogKey": "pull-up",
	"name": "Pull-Up",
	"category": "strength",
	"equipment": "pull-up-bar",
	"aliases": [{ "alias": "Weighted Pull-Up", "importDefault": true }],
	"loadType": "bodyweight",
	"trainingTypeOf": null,
	"watch": null,
	"primaryMuscles": ["lats"],
	"secondaryMuscles": ["biceps", "upper-back"],
	"level": "intermediate",
	"force": "pull",
	"mechanic": "compound",
	"instructions": [],
	"noInstructionsReason": "missing",
	"unassistedVersion": null
}
```

Every field except `retired` is required.

| Field                                                         | Value                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `catalogKey`                                                  | Lowercase words joined by hyphens. Permanent once released, also when the name changes                                          |
| `name`                                                        | See [names](#names-and-aliases)                                                                                                 |
| `category`, `equipment`, `primaryMuscles`, `secondaryMuscles` | Keys from `lookups.ts`. `equipment` is `null` for exercises that need none, sports and outdoor activities                       |
| `aliases`                                                     | Other terms people type. `importDefault` marks the exercise that an import of a shared alias picks                              |
| `loadType`                                                    | `external`, `assisted` or `bodyweight`                                                                                          |
| `trainingTypeOf`                                              | The key of the exercise this is a way of doing, such as `running` for Tempo Run, or `null`                                      |
| `watch`                                                       | `null`, or the matching types: `healthkit`, `location` (`indoor`, `outdoor`, `pool`, `openWater` or `null`) and `healthConnect` |
| `level`                                                       | `beginner`, `intermediate` or `expert`                                                                                          |
| `force`, `mechanic`                                           | `push`, `pull` or `static`; `compound` or `isolation`; or `null` for both                                                       |
| `instructions`                                                | The steps in order, or an empty list                                                                                            |
| `noInstructionsReason`                                        | `null` with instructions. Without them, `not-needed`, or `missing` when they failed review or are not written yet               |
| `unassistedVersion`                                           | For an assisted exercise, the key of the exercise it works towards. Otherwise `null`                                            |
| `retired`                                                     | `true` once the catalog drops the exercise. Keep the file, because instances keep the history                                   |

An entry in `lookups.ts` can be `retired: true` too, and then only retired exercises may use it. `splitFrom` on new equipment names the equipment it was split from, and must be there from the first release that has the new one. Gyms with the original are then given the new one, once.

## What the checks enforce

`db/catalog/checks.ts` holds the rules, and each has a made-up bad file in `checks.test.ts`. Names and aliases are compared ignoring case, hyphens and spaces.

### Names and aliases

- Names are unique, retired exercises included, and in Title Case with only letters, digits, spaces, hyphens and straight apostrophes (`90/90` is the exception).
- `Pull-Up`, `Push-Up`, `Sit-Up`, `Step-Up`, `Single-Arm` and `Close-Grip` are hyphenated. It is `Single-Arm`, not `One-Arm`; `Triceps`, not `Tricep`; `EZ Bar`, not `EZ Curl Bar`.
- Modifiers come before the equipment: `Incline Dumbbell Bench Press`. Names are singular; `NAMES_IN_S` lists the last words that may end in "s".
- No abbreviations, except the few in `NAME_ABBREVIATIONS`.
- An alias never equals an exercise's name, and at most one exercise is the import default for it. Give every shared alias a default once all its exercises are in.

### Muscles, force and mechanic

- One to three primary and at most four secondary muscles, none listed twice.
- `full-body` stands alone. `cardio` is the only primary muscle, with at most three secondary ones.
- Only the exercises in `NO_MUSCLES` may have no muscles.
- Force and mechanic are both empty for Cardio, Mobility, Sports & Classes and loaded carries (Strongman names ending in "Carry"), and both filled for everything else.

### Links

- `trainingTypeOf` and `unassistedVersion` name another, existing exercise.
- A training type's parent is not a training type itself.
- Only an assisted exercise has an `unassistedVersion`, and that one is not assisted.

### Instructions

- 2 to 5 steps and 25 to 90 words in total.
- No "Tip:", "Note:", "starting position" or "recommended amount of repetitions".
- No two exercises have the same text, and none shares 10 words in a row, or a whole sentence of 7 words or more, with the old catalog.

A script can't check everything: it accepts any of the three levels, for example, whether or not the level fits. The [authoring standards](https://github.com/soodoh/openfit/issues/484#issuecomment-8132181585) and [naming rules](https://github.com/soodoh/openfit/issues/166#issuecomment-8060253640) cover the rest.
