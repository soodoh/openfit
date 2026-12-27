# Exercise catalog: gap check and exceptions

Retrieved 2026-12-26. The lists were compared by meaning, not only by spelling.

## Sources

| Source             | Names              | How complete                                                                                 |
| ------------------ | ------------------ | -------------------------------------------------------------------------------------------- |
| Hevy               | 455                | Appears full. Read from the public web app's own script bundle                               |
| Strong             | 253                | Probably full, but from third-party copies of the app's list; Strong publishes none          |
| ExRx               | 986                | Main lists only, from Internet Archive copies because the live site blocks automated reading |
| Boostcamp          | 610                | Partial: public guides and program pages, with near-duplicates                               |
| MacroFactor        | 194                | About 16% of its library, mostly recent additions. Absence proves nothing                    |
| Published programs | 61 program entries | A sample. 33 come from Liftosaur's versions, which sometimes substitute exercises            |

## How the "commonly programmed" test was applied

- A variation needs a sampled program or two libraries.
- New movements found **only** in ExRx and MacroFactor were not added. Both are encyclopedias of about 1,000 exercises, so together they show that a movement exists, not that it is popular. This is stricter than the written rule.
- Distinct movements with less support are kept and listed in [thin-evidence.md](thin-evidence.md).

## Added because of the gap check

- **Chest, shoulders:** Band Chest Press, Band Chest Fly, Incline Cable Chest Press, Decline Smith Machine Bench Press, Close-Grip Smith Machine Bench Press, Dumbbell Around the World, Barbell Pullover, Barbell Front Raise, Band Front Raise, Band Lateral Raise, Cable Shoulder Press, Viking Press, Cable Y Raise, Lu Raise
- **Back:** Band Row, Band Lat Pulldown, Kelso Shrug, Kipping Pull-Up, Negative Pull-Up
- **Arms:** Barbell Preacher Curl, Barbell Skull Crusher, Single-Arm Overhead Dumbbell Triceps Extension, Ring Biceps Curl, Ring Triceps Extension, Ring Fly
- **Legs:** Seated Leg Press, V-Squat, Dumbbell Front Squat, Split Squat, Cossack Squat, Reverse Nordic Curl, Band-Assisted Nordic Hamstring Curl, Dumbbell Deadlift, Smith Machine Deadlift, Trap Bar Romanian Deadlift, B-Stance Romanian Deadlift, Cambered Bar Squat
- **Core and bodyweight:** GHD Sit-Up, Cable Side Bend, Captain's Chair Leg Raise, Hanging Oblique Knee Raise, Hollow Rock, Reverse Plank, Plank Push-Up, Plank Shoulder Tap, Scapular Push-Up
- **Conditioning:** Sumo Deadlift High Pull, Burpee Broad Jump, Sprint

## Rejected, although two or more sources list them

| Movement                                                                                                                                                                                      | Why                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Climbing, Skiing, Snowboarding, Skating, Boxing, Yoga, Pilates, Aerobics, HIIT, Stretching, Warm Up                                                                                           | Activities or session labels, not exercises with cues and an illustration |
| Band Squat, Band Deadlift, Band Shrug                                                                                                                                                         | Band versions of barbell lifts (default exclusion)                        |
| Band Hammer Curl                                                                                                                                                                              | Grip change; alias of Band Curl                                           |
| Jump Shrug, Press Under                                                                                                                                                                       | Olympic sub-phase drills (default exclusion)                              |
| High Knee Skip, Lateral Shuffle, Butt Kick                                                                                                                                                    | Sprint and agility drills (default exclusion)                             |
| Wide-Grip Bench Press, Wide-Grip Pull-Up                                                                                                                                                      | Grip changes with comparable loads; aliases                               |
| Reverse-Grip Concentration Curl, Gorilla Row, seated or single-arm copies                                                                                                                     | Fail the separate-record test; aliases where people would type them       |
| Iso-Lateral machine versions                                                                                                                                                                  | One-sided copies of the machine entry; aliases                            |
| Squat Row                                                                                                                                                                                     | Combination move                                                          |
| Neck Side Bend, machine neck curl and extension, Roman Chair Side Bend, Machine Deadlift, Smith Machine Upright Row, Jacob's Ladder, VersaClimber, rotator cuff machines, Incline Machine Fly | Found only in ExRx and MacroFactor                                        |

## Drafted, then cut for lack of evidence

These variations had at most one library and no program. Most live on as aliases: Decline Dumbbell Fly, Low-to-High Cable Fly, Dumbbell Squeeze Press, Drag Curl, Zottman Curl, Overhead Cable Curl, Cross-Body Hammer Curl, Tate Press, Reverse-Grip Triceps Pushdown, Behind-the-Back Wrist Curl, Trap Bar Shrug, Z Press, Single-Leg Leg Extension, Barbell Walking Lunge, Smith Machine Lunge, Dumbbell Lateral Lunge, Smith Machine Hip Thrust, Barbell Jump Squat, Seated Box Jump, Stability Ball Knee Tuck, Devil Press, Dumbbell Push Press, Kettlebell Push Press, Kettlebell Deadlift.

## Named exceptions

| Exercise                                                                 | Rule it bends                | Reason                                                                                                            |
| ------------------------------------------------------------------------ | ---------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Snatch Balance, Muscle Snatch                                            | No Olympic sub-phase drills  | Both are prescribed as lifts in their own right, with their own loads, in the sampled Catalyst Athletics programs |
| Dumbbell Goblet Squat, Kettlebell Goblet Squat                           | Loads must not be comparable | An exercise has one equipment value, so merging them would hide the lift from gyms with only one of the two       |
| Barbell and EZ Bar versions of the curl, preacher curl and skull crusher | Loads must not be comparable | Same reason                                                                                                       |
| Battle Ropes, High Knees                                                 | Singular names               | Nobody uses the singular                                                                                          |

## Equipment choices worth knowing

An exercise has one equipment value, which drives the Gym filter:

- Farmer's, suitcase and overhead carries are **Dumbbell**, not Other, so ordinary gyms see them.
- Landmine lifts, Safety Bar Squat and Cambered Bar Squat are **Barbell**, although the last two need a special bar.
- Inverted Row is **Barbell** (a bar in a rack).
- Back Extension, Glute-Ham Raise and GHD Sit-Up are **Machine**.
- L-Sit is **Bodyweight**, because it can be done on the floor.

## For implementation

- **Plurals and "tricep"/"bicep".** Search matches an unbroken phrase, so "pull ups" and "squats" miss the obvious entries. The manifest adds common singular forms as aliases but not plurals. Making search and import ignore a trailing "s" on each word would fix this better than hundreds of aliases.
- **Content sources without text.** The legacy rows behind Push Press, Side Plank and Single-Arm Kettlebell Swing have no instructions. All instructions are being rewritten anyway.
