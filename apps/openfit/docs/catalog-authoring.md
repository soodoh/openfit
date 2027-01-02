# Writing Exercise catalog content

How to choose an exercise's muscles, level, force and mechanic, write its instructions, and review both. [Exercise catalog files](exercise-catalog.md) covers the file format, the commands, and the rules CI checks. This guide covers what a script can't judge.

## Metadata

Judge the exercise by its main name and equipment, done in its most common form. An alias adds no muscles and doesn't raise the level. Work through a whole family together (all rows, all squats), so that similar exercises get matching answers and each difference has a reason. An assisted or lighter version keeps the same muscles, and an assisted one is a level lower. Legs that only lighten the load count as assistance and add no muscles, as in Jumping Pull-Up and Rack Chin; leg drive that is part of the lift, as in a push press, does count. A tucked lever or planche is a level lower too. A kip keeps the level. A lowering-only version, such as Negative Pull-Up, takes the full load, so it keeps the level.

### Muscles

- **Primary** muscles drive the movement and usually limit the set. Give one or two, the most worked first. Use three only when three regions really share the work, as in a deadlift: `glutes`, `hamstrings` and `lower-back`.
- **Secondary** muscles clearly help move the load. Give at most four, the most worked first.
- **Leave out stabilisers**: muscles that only keep the body still, guide the load or move a joint a little, such as the abdominals in a standing curl. In a hold or a carry, keeping still is the exercise, so those muscles count.
- **Stretches and foam rolling:** primary is the muscle stretched or rolled.
- **`full-body`** is for whole-body explosive or cyclic lifts, such as Clean and Jerk, Thruster or Burpee (although Burpee's category is Cardio), and for whole-body classes, such as Pilates. It stands alone. A lift with clear prime movers, such as a swing, lists those instead.

| Sports, classes and cardio                           | Muscles                                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Endurance activities and most sports                 | `cardio` primary, up to three clearly worked muscles secondary, those of the defining action first |
| Whole-body strength or mobility classes              | `full-body`                                                                                        |
| Sports with an obvious prime mover, such as climbing | The real muscles                                                                                   |
| Meditation, Breathwork, Fishing                      | None                                                                                               |

Some muscles need a rule of their own:

- `shoulders` is all three heads of the deltoid, and the rotator cuff.
- `upper-back` is the rhomboids and the middle and lower trapezius. `traps` is the upper trapezius: list it where the shoulders are shrugged or the arms raised against a load, as in shrugs, upright rows and lateral raises, but not in ordinary rows and face pulls. See loads hanging from the arms, below.
- `abdominals` includes the obliques and the deep core.
- `forearms` counts where you hang from your hands or grip a heavy or fast-moving free weight, as in pull-ups, deadlifts, swings and carries.
- **Loads hanging from the arms:** `forearms`, `traps` and `upper-back` all count where a bar or machine handles hang from the arms, as in barbell, trap bar and Smith machine deadlifts, Romanian deadlifts and Barbell Hack Squat, and in carries. None of them count where dumbbells, kettlebells, bands or cables are only held during a squat, lunge or deadlift. Rows and shrugs follow their own rules, below.
- `lower-back` counts where it holds a loaded torso up, as in barbell squats and bent-over rows, but not where the torso is upright and lightly loaded, or supported.
- The serratus anterior, which draws the shoulder blade forward, has no muscle of its own. List `chest` for it, as in Scapular Push-Up.
- Hip flexors have no muscle of their own. Where they do much of the work or are stretched, list `quadriceps` for them, because one of the quadriceps flexes the hip: secondary in a hanging leg raise, primary in a hip flexor stretch.

Leg exercises:

- **Squats, lunges, leg presses and step-ups** have `quadriceps` and `glutes` as primary, then `adductors` and `hamstrings`. When more than four secondary muscles qualify, drop `hamstrings` first, then `upper-back`.
- **Knee-led versions** have `quadriceps` alone as primary, because raised heels, knees far forward or a held shin or back leave the knees most of the work: Heels-Elevated Goblet Squat, Hindu Squat, Spanish Squat, Wall Sit, Poliquin Step-Up. In a Sissy Squat only the knee moves under load, so it is `isolation` with no secondary muscles.
- **Barbell and sandbag** lunges, split squats and step-ups add `lower-back`, as the squats do. Smith machine and other machine versions don't, because the rails support the load.
- **Loads held high:** add `shoulders` when the load is held overhead, and `upper-back` when it is hugged or held in the elbows, as in sandbag and Zercher squats. A front rack adds neither.
- **Deadlifts** have `glutes`, `hamstrings` and `lower-back` as primary, then `quadriceps`. Upright ones (sumo, trap bar, Jefferson) have `quadriceps` and `glutes` as primary instead; a wide or straddled stance adds `adductors`. When more than four secondary muscles qualify, drop `upper-back` first, then `traps`. Jefferson Deadlift follows the squat order, because it is closer to a Barbell Hack Squat.
- **Romanian and stiff-legged deadlifts, good mornings, pull-throughs and swings** have `glutes` and `hamstrings` as primary, then `lower-back`, even with body weight only or on a Smith machine, because the torso leans over.
- **Suitcase Deadlift** adds `abdominals` and `forearms`, because resisting the one-sided load is the point of it. Other one-sided lifts add neither for that.
- **Back extensions** have `lower-back` as primary, then `glutes` and `hamstrings`. Reverse hyperextensions are the other way round.
- **Hip thrusts and glute bridges** have `glutes` as primary, then `hamstrings`.
- **Hip abduction**, including clamshells and lateral walks, has `abductors` as primary, then `glutes`.
- **Leg curls** have `calves` as secondary, because the gastrocnemius, a calf muscle, also bends the knee.
- **Shin exercises**, such as Tibialis Raise, have `calves` as primary, because the shin has no muscle of its own.

Chest and back exercises:

- **Chest presses** have `chest` as primary, then `triceps` and `shoulders`. Put `shoulders` first on an incline, with a wide or reverse grip, and in plate presses. Close-grip bench presses have `triceps` and `chest` as primary; floor and pin presses don't.
- **Chest flys** have `chest` as primary, then `shoulders`.
- **Pullovers** with a dumbbell or barbell have `lats` and `chest` as primary, then `triceps`. Machine Pullover has `lats`, then `chest`, because the pads take the load at the elbows. Straight-Arm Pulldown has `lats`, then `triceps`.
- **Rows** have `lats` and `upper-back` as primary, then `biceps` and `shoulders`, for the rear deltoid. Put `upper-back` first with a wide grip, or where a horizontal or chest-supported torso pulls to the chest, as in Pendlay, seal and inverted rows. Machine Row follows Seated Cable Row.
  - Add `lower-back` where the torso leans over without support, including on a Smith machine, but not in seated or standing cable, band and machine rows.
  - Add `forearms` with a barbell, a landmine or a Smith machine, or where you hang from your hands, but not with dumbbells, kettlebells, cables, bands or other machines.
- **Squat rows** have `quadriceps`, `glutes` and `upper-back` as primary, then `lats`, `biceps`, `adductors` and `shoulders`.
- **Pull-ups and pulldowns** have `lats` as primary, then `upper-back` and `biceps`, and no `shoulders`. An underhand grip puts `biceps` first. Pull-ups add `forearms`; pulldowns don't. Sternum Pull-Up adds `upper-back` as primary, and Towel Pull-Up `forearms`. In L-Sit Pull-Up, `abdominals` and `quadriceps` replace `forearms`, because the leg hold is the point of it.
- **Push-ups** follow the chest presses. Raised feet count as an incline and raised hands as a decline, so Decline Push-Up puts `shoulders` first, as does Hindu Push-Up. Close-grip and diamond push-ups have `triceps` and `chest` as primary, and Pseudo Planche Push-Up `shoulders` and `chest`. Add `abdominals` where the trunk turns or a knee is drawn up, as in T Push-Up and Spiderman Push-Up.
- **Dips** have `triceps` and `chest` as primary, then `shoulders`. Chest Dip has `chest` alone as primary; bench, floor and machine dips have `triceps` alone, because the torso stays upright.
- **Muscle-ups** have `lats` and `triceps` as primary, one from each half, then `chest`, `upper-back`, `biceps` and `forearms`. With a kip, `abdominals` replace `forearms`.
- **Rope climbs** have `lats` and `forearms` as primary, then `upper-back` and `biceps`.

Shoulder exercises and straight-arm holds:

- **Overhead presses**, and pike and handstand push-ups, have `shoulders` as primary, then `triceps` and `traps`. Landmine Press and Landmine Push Press have `chest` instead of `traps`, because they press forwards as well as up. Bottoms-Up Kettlebell Press adds `forearms`.
- **Push presses** add `quadriceps` and `glutes` after `triceps`.
- **Handstand holds and walks** follow the overhead presses and add `abdominals`.
- **Shrugs** have `traps` as primary, then `forearms` and `upper-back`, also with dumbbells. Leave out `forearms` with cables and bands. Kelso Shrug has `upper-back` as primary, then `traps`.
- **Support holds** have `triceps` and `shoulders` as primary, then `upper-back`, `chest` and `lats`.
- **Levers and planches** have as primary the muscles that hold the shoulders: `lats` in a front lever, `shoulders` in a planche, `shoulders` and `chest` in a back lever. The trunk is secondary: `abdominals` face up, `lower-back` and then `glutes` face down with straight legs. Planches list `abdominals` first. Elbow Lever has `lower-back` as primary too, and Human Flag `abdominals`.
- **Hangs:** a passive hang has `forearms` alone and is `isolation`. Where the shoulders stay engaged, add `upper-back` and `lats`.

### Values from the manifest

Name, category, equipment, aliases, load type, training type parent and watch types come from the [approved manifest](https://github.com/soodoh/openfit/blob/412adeb1dd4016456b5f2c7db3759924e8ab74f4/docs/research/exercise-catalog-manifest/exercises.json), with [these changes](https://github.com/soodoh/openfit/issues/484#issuecomment-8132181585):

- **Load type:** exercises whose `bodyweightCandidate` is `full` become `bodyweight`, except these eight, which stay `external`: Handstand Push-Up, Kipping Handstand Push-Up, Deficit Handstand Push-Up, Rope Climb, Legless Rope Climb, Scapular Pull-Up, Front Lever Row and Burpee Pull-Up. All `partial` candidates stay `external`.
- **Unassisted version:** the machine-assisted and band-assisted pull-ups link to `pull-up`, both assisted dips to `dip`, and `band-assisted-nordic-hamstring-curl` to `nordic-hamstring-curl`.

### Level

| Level          | Strength, power and mobility                                                                                                                                                                                | Sports, classes and training types: a newcomer's first session     |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `beginner`     | Simple, stable and safe to learn on day one: machines, cables, basic dumbbell and bodyweight moves, stretches                                                                                               | Anyone can start: Tennis, Easy Run                                 |
| `intermediate` | Free-weight compounds that need bracing or a hinge, real strength relative to body weight, or balance on one side: Back Squat, Bench Press, Pull-Up, Dip, Bulgarian Split Squat, Kettlebell Swing, Box Jump | Needs a fitness base or a basic skill: Threshold Ride, Bouldering  |
| `expert`       | High skill, explosive barbell work, advanced gymnastic leverage, or high-impact reactive jumps: Clean and Jerk, Muscle-Up, Pistol Squat, Depth Jump                                                         | Needs training or supervision to be safe: Freediving, Ice Climbing |

Simple single-joint barbell lifts, basic bodyweight holds and light carries are `beginner` too. Steady cardio, such as Walking or an exercise bike, is `beginner`.

Free-weight hinges are `intermediate`, dumbbell and kettlebell ones included; band, cable, machine and Smith machine hinges are `beginner`. Hip thrusts and glute bridges are `beginner`, except with a barbell, and except hip thrusts on one leg.

Bodyweight, dumbbell and kettlebell lunges, split squats and step-ups are `beginner`, unless the rear foot is raised or the load is overhead. Leg curls with the hips raised and the feet on a ball, sliders or straps are `intermediate`.

Barbell bench and floor presses are `intermediate`. Dumbbell, kettlebell, Smith machine, cable and machine ones are `beginner`, except Single-Arm Dumbbell Bench Press, where the one-sided load must be balanced on a bench. Free-weight rows with an unsupported torso are `intermediate`; supported, Smith machine, cable, band and machine rows are `beginner`. Pull-ups that put most of the load on one arm, such as Archer Pull-Up, are `expert`.

Two-arm push-ups with steady hands are `beginner`, including close-grip, diamond, decline and deficit ones. Rings, a forward lean, a sideways shift, an added leg or trunk movement, a pike or a jump make them `intermediate`; one arm or a handstand makes them `expert`.

Barbell and log overhead presses, and those behind the neck or with the kettlebell upside down, are `intermediate`; other overhead presses are `beginner`, also with one arm. Push presses are `intermediate`, even with a barbell, because the bar isn't caught in a dip or squat. Shrugs are `beginner`. Full levers and planches are `expert`.

### Force and mechanic

Cardio, Mobility, Sports & Classes and loaded carries have neither. Everything else has both.

**Force** follows the movement pattern. For anything not listed, use the closest pattern by joint action, not by name: a Reverse Nordic Curl extends the knee, so it is `push`.

| Force    | Patterns                                                                                                                  |
| -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `push`   | Squats, lunges, leg presses, leg extensions, calf raises, presses, push-ups, dips, triceps extensions, jumps, sled pushes |
| `pull`   | Hinges, rows, pull-ups, pulldowns, curls (arm, leg and wrist), shrugs, crunches, leg raises, twists                       |
| `static` | Holds                                                                                                                     |

Awkward cases:

| Exercise                                                                   | Force    | Why                                                                                           |
| -------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------- |
| Lateral and front raises, chest flys                                       | `push`   | They train the pressing muscles                                                               |
| Reverse flys, pull-aparts, pullovers, Y raises                             | `pull`   | They train the rowing and pulldown muscles                                                    |
| Upright rows                                                               | `pull`   | The load is pulled up along the body                                                          |
| Hip abduction, side-lying leg raises                                       | `push`   | The leg presses outwards                                                                      |
| Clamshells, reverse clamshells                                             | `push`   | They follow hip abduction                                                                     |
| Deadlifts that look like squats: sumo, trap bar, Jefferson                 | `pull`   | Every deadlift is `pull`; Barbell Hack Squat is a squat, so `push`                            |
| Holds where the limbs move, such as Glute Bridge March                     | `static` | The listed muscles hold a position                                                            |
| Handstand Walk                                                             | `static` | The body is held while the hands step                                                         |
| Hip adduction                                                              | `pull`   | The leg is drawn inwards                                                                      |
| Hip thrusts, glute bridges                                                 | `push`   | The hips press the load up; there is no hinge to pull out of                                  |
| Kickbacks, pull-throughs, back extensions                                  | `pull`   | They are hinges, or the top half of one. A triceps kickback is a triceps extension, so `push` |
| Snatches, cleans, high pulls, swings                                       | `pull`   | The pull from the floor or the hinge makes the lift                                           |
| Jerks, push presses, thrusters                                             | `push`   | The drive overhead makes the lift                                                             |
| Wall Walk                                                                  | `push`   | The arms push the body up the wall                                                            |
| Lifts that pull and then press: Clean and Jerk, Clean and Press, Muscle-Up | `pull`   | The first part decides                                                                        |
| Squat rows                                                                 | `pull`   | The row makes the lift; the squat adds to it                                                  |
| Slams                                                                      | `pull`   | The ball is pulled down                                                                       |
| Backward overhead and rotational throws                                    | `pull`   | They are a hinge and a twist                                                                  |
| Other throws, such as Chest Pass and Wall Ball                             | `push`   | The ball is pushed away                                                                       |
| External rotation                                                          | `pull`   | It trains the rear of the shoulder                                                            |
| Internal rotation, Turkish Get-Up                                          | `push`   | They train or use the pressing muscles                                                        |
| Side bends, rollouts, neck flexion and extension, tibialis raises          | `pull`   | Like a crunch or a curl, they draw one part of the body towards another                       |
| Pallof Press                                                               | `static` | The trunk resists turning; the arms only move the handle                                      |

**Mechanic** is `compound` when two or more joints move under load, and `isolation` when one does. Count the spine as one joint. Hinges, back extensions and hip thrusts are `compound`, although the knees barely move; a glute kickback is `isolation`. The shoulder and shoulder blade count as one joint, so flys, pullovers and Scapular Pull-Up are `isolation`. In a lift that moves, count only the joints that move, so Front Lever Raise is `isolation`. In a hold, count the joints the listed muscles are holding: a plank held by the trunk alone is `isolation`.

## Instructions

Write from your own knowledge of the movement. Don't open the old catalog's text (`db/seedData/exercises.ts`) or any other site's, because much of it was copied from elsewhere. Only reviewers look up facts in references, and they never copy wording.

- Write 2–5 steps and 25–90 words, in the imperative. Most strength compounds need 3–5 steps and 40–85 words.
- Cover the setup, the movement and the return, so that someone who has never seen the exercise could do it.
- Match the approved muscles.
- Include the safety step where there is one, such as setting the safeties or how to bail out.
- Say how to put the load back where the way out isn't obvious: walking a bar back into the rack, or locking a machine before letting go.
- Leave out sets, reps and weight, except where they define the exercise, as in Tabata. Make no claims about health, injury or fat loss.
- **Training types**, such as Tempo Run, cover purpose, structure and effort in plain words, not heart rate zones.
- **Sports and classes** have none by default: use `not-needed`. Write them only where there is a technique to cue, such as Shadow Boxing or Breathwork.

CI also rejects a whole sentence of seven or more words that the old catalog happens to share, so ordinary setups such as "Stand with your feet shoulder-width apart." can fail. Reword the sentence or join it to the next instruction. If this happens often in the pilot, report it, so that `COPIED_SENTENCE_WORDS` in `db/catalog/checks.ts` can be raised.

An attempt fails when a reviewer or the maintainer rejects the text; rewording after a CI message doesn't count. After three failed attempts, leave the text empty with the reason `missing`.

## Higher-risk exercises

A reviewer checks these instructions against at least one recognised reference and records the link in the batch's review table, never in the exercise file. Reviewers may add to this list for a batch, never remove from it:

- everything in the Olympic Weightlifting and Powerlifting categories
- barbell, trap bar and Smith machine squats, deadlifts, good mornings, bench presses and overhead presses
- anything that loads the neck or is done behind it, and upright rows
- handstands, levers, planches and muscle-ups
- depth jumps, stone, tire, yoke and log lifts, breathwork, and anything rated `expert`

## Review and approval

The maintainer approves every batch before its pull request is opened, and the pull request links that approval. A merge proves nothing, because the automation can merge these files by itself.

Until the app switches to this catalog, title these pull requests `chore(catalog): …` and add no changeset.

### Metadata batches, about 100 exercises

The 20 illustration pilot exercises are approved first.

1. Two agents map every exercise from this guide. Neither sees the other's answers or the old catalog's.
2. A third agent suggests an answer, with a reason, wherever they disagree.
3. The maintainer approves the whole batch in compact tables. Disagreements and differences from the old catalog come first.
4. Before opening the pull request, check that the files hold what was approved. The approval is a comment on [#550](https://github.com/soodoh/openfit/issues/550) whose title starts with `## Approved:`, with a `| Exercise | Level | Primary | Secondary | Force | Mechanic |` table where `–` means empty. To correct an approved value, post a new approval with the exercise's whole row: it replaces the earlier one. In `apps/openfit`, save every approval and the manifest, then compare them:

   ```bash
   gh api repos/soodoh/openfit/issues/550/comments --paginate \
     --jq '.[] | select(.user.login == "soodoh" and (.body | startswith("## Approved:"))) | .body + "\n"' >/tmp/approval.md
   gh api "repos/soodoh/openfit/contents/docs/research/exercise-catalog-manifest/exercises.json?ref=412adeb1dd4016456b5f2c7db3759924e8ab74f4" \
     -H "Accept: application/vnd.github.raw+json" >/tmp/manifest.json
   bun scripts/check-catalog-approval.ts --manifest /tmp/manifest.json /tmp/approval.md
   ```

   It reports each difference in level, muscles, force, mechanic and the [values from the manifest](#values-from-the-manifest) except the unassisted version, and every file without an approval row. A reviewer can run a copy of the base branch's script against a pull request's files with `--exercises <directory>`, without installing anything.

### Instruction batches, about 50 exercises

1. The catalog checks pass.
2. A reviewer that did not write the texts applies the checklist below to every one.
3. The maintainer reads every higher-risk exercise, and a script-picked random 10% of the rest, at least five. One safety or factual error in that sample sends the whole batch back.

The first 40 are a pilot of every kind of exercise, including the 20 illustration pilot exercises, which the maintainer reads in full and judges before seeing the reviewer's verdicts. The rest starts once at least 36 are accepted and the reviewer missed no safety error. Otherwise fix this guide and try a fresh 40.

### Instruction checklist

Fail a text if any answer is yes:

- [ ] Does it describe the wrong movement, setup, equipment or order of steps?
- [ ] Does it contradict the approved muscles?
- [ ] Could a cue cause injury, or is an essential safety step missing?
- [ ] Does it make a medical, injury or fat loss claim?
- [ ] Does it prescribe sets, reps or weight that don't define the exercise?
- [ ] Would someone who has never seen the exercise be unable to follow it?
- [ ] Is it higher-risk, with no reference checked and linked?

### Later changes

After launch, edits go through ordinary pull requests with the same checks and checklist. The maintainer still approves higher-risk instructions and any change to a primary muscle.
