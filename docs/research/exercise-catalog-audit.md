# Research: Primary-Source Audit of OpenFit's 873 `free-exercise-db` Exercises

**Ticket:** Wayfinder `#164` — _Audit the 873 free-exercise-db exercises for gaps, redundancies, misclassifications, and modern staples_ (parent map: `#162`)  
**Primary Sources Audited:**
- `apps/openfit/db/seedData/exercises.ts` (873 exercises, 17,634 lines, 916.8 KB)
- `apps/openfit/db/seed.ts` (448 lines), `apps/openfit/db/schema/exercises.ts`, `apps/openfit/db/schema/reference.ts`
- Upstream `yuhonas/free-exercise-db` (`schema.json` & `README.md`, derived from `wrkout/exercises.json` / legacy Bodybuilding.com scrape)
- Authoritative external references: ExRx.net Exercise Directory classification system, NSCA *Essentials of Strength Training and Conditioning* (4th ed.), Hevy built-in library & API taxonomy, Strong built-in library, Boostcamp, and MacroFactor Workouts

---

## Executive Summary

OpenFit currently seeds **873 exercises** verbatim from `yuhonas/free-exercise-db` (a public-domain restructure of `wrkout/exercises.json`, originally scraped from Bodybuilding.com circa 2013–2014). While the dataset has zero duplicate IDs or exact duplicate names and gives broad initial coverage, programmatic inspection of all 873 records reveals severe structural decay across equipment, muscles, categories, difficulty levels, naming, and instructions:

1. **Systemic Taxonomy & Metadata Defects:**
   - **Equipment is broken at the edges:** **122 exercises (14.0%)** are dumped into `"other"` (spanning 11 distinct gear families, from pull-up bars and dip bars to sleds, rings, plyo boxes, trap bar, ab wheel, and misclassified machines/bands/foam rollers/pure bodyweight). Another **188 exercises (21.5%)** are split arbitrarily across `equipment: null` (**77**, mostly stretching) and `equipment: "body only"` (**111**, mostly strength), yet **27** of those 188 actually require pull-up bars, parallel bars, partners, dumbbells, exercise balls, or machine pads. Even named categories have glaring errors (e.g., `Bodyweight Flyes` is classified as `e-z curl bar`; `Close-Grip EZ Bar Curl` and `Smith Incline Shoulder Raise` are `barbell`).
   - **Muscle mappings have structural and biomechanical bugs:** Every single exercise has **exactly 1 primary muscle** (an artifact of upstream `schema.json`'s single-item tuple schema). **9 exercises** list the exact same muscle in *both* `primaryMuscles` and `secondaryMuscles`. **Glutes** receive only **22 primary entries (2.5%)** versus **148 for quadriceps (17.0%)**. Nine bench/floor/board/pin presses list `triceps` as primary instead of `chest`; `Cable Hip Adduction` lists `quadriceps`; `Rowing, Stationary` and 12 other cardio entries list `quadriceps`; `Box Jump` variants list `hamstrings` or `adductors`.
   - **Categories, force, mechanic, and levels are incoherent:** `powerlifting` houses `Barbell Hip Thrust`, `Barbell Glute Bridge`, `Glute Ham Raise`, and `Dumbbell Floor Press`, while `Barbell Bench Press`, `Barbell Squat`, and `Barbell Deadlift` sit in `strength`. Eleven core/strength exercises (`Superman`, `Stomach Vacuum`, `Scissor Kick`, `Toe Touchers`, `Frog Hops`, `Split Squats`) sit in `stretching`, and `Isometric Chest Squeezes` sits in `plyometrics`. **93.4% of plyometrics (57/61)** are rated `beginner` (0 `expert`), while **12 simple partner stretches** account for **21.1% of all `expert` exercises (12/57)**.
   - **Instructions & names carry heavy scrape rot:** **5 exercises have 0 instructions** (including `Push Press`, `One-Arm Kettlebell Swings`, and `Side Bridge`), **2 contain empty-string steps**, **2 pairs share 100% verbatim identical instructions**, **220 exercises (25.2%) exceed 150 words** (peaking at 580 words / 24 steps for `Power Clean`), and literal scrape/typo defects (`ring-3` in 4 exercises, `exerise`, `Being by/in`, `You feet`, `incline an bench`, `to to`) survive verbatim.

2. **Substantial Redundancy & Filler Bloat (~37%–55% prunable):**
   - Hundreds of rows represent 2013 Bodybuilding.com encyclopedia filler: **123 stretches** (including 14 separate body-part foam-roll/SMR rows and 13 partner stretches), **30 partner-required moves** overall, **34 Westside equipped-powerlifting specialty rows** (chains/bands/reverse bands/boards/pins), **53 kettlebell rows** (39 clean/jerk/snatch/press permutations, yet *no* two-hand kettlebell swing), **50 bicep curls**, **71 tricep rows**, **93 abdominal rows**, **14 wrist-curl variants**, **16 exact/near-duplicate second copies**, and dozens of novelty gimmicks (`Kettlebell Pirate Ships`, `Squat with Plate Movers`, `Spell Caster`, `London Bridges`, `Bodyweight Flyes`, `Hug A Ball`).
   - A clean, curated, broad-discipline catalog covering all 8 training domains sits comfortably at **~380–450 built-in exercises** (~320–380 retained/repaired legacy entries + ~55–75 verified modern staple additions)—matching industry leaders **Hevy (400+)** and **Strong (450+)** while keeping bundled illustration volume squarely inside map `#162`'s **~15–25 MB** static asset budget.

3. **Critical Modern Staples Missing or Unsearchable:**
   - Programmatic verification against all 873 records separates **20 staples that exist only under archaic/broken names or wrong equipment/category** (e.g., Bulgarian Split Squat exists only as `Split Squat with Dumbbells` / `One Leg Barbell Squat`; Standing Cable Lateral Raise as `Standing Low-Pulley Deltoid Raise`; Reverse Pec Deck as `Reverse Machine Flyes`; Pec Deck as `Butterfly`; Nordic Hamstring Curl as `Natural Glute Ham Raise`; Assault/Air Bike's name is hijacked by a floor ab crunch `Air Bike`) from **~60 genuinely absent modern staples** (`Dumbbell Romanian Deadlift`, `Single-Leg RDL`, `Machine Hip Thrust`, `Pendulum Squat`, `Belt Squat`, `Pendlay Row`, `Seal Row`, `Machine Assisted Pull-Up/Dip`, `Weighted Parallel Bar Dip`, `Machine Lateral Raise`, `Bayesian Cable Curl`, `Two-Hand Kettlebell Swing`, `Burpee`, `Wall Ball`, `SkiErg`, `Pause Squat/Bench/Deadlift`, `Bird Dog`, `Copenhagen Plank`, `Hollow Body Hold`, `Toes to Bar`, `L-Sit`, `Suitcase Carry`, `Pigeon Stretch`, `Couch Stretch`, `Thoracic Rotation`).

---

## 1. Complete Quantitative Audit of the 873 Exercises

All counts below were computed directly against `apps/openfit/db/seedData/exercises.ts` (commit `origin/main`). Basic dataset invariants verified:
- **Total exercises:** `873` (`0` duplicate exact names, `0` case-insensitive duplicate names, `0` duplicate IDs).
- **Images per exercise:** `2` for all `873` rows (`1,746` total `.jpg` references fetched at seed time from `raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises` in `apps/openfit/db/seed.ts:11-12`).
- **Primary muscles per exercise:** `1` for all `873` rows (`0` exercises have 0 or 2+ primary muscles).

---

### 1.1 Equipment Distribution & Defects

OpenFit seeds 12 `equipment` rows in `apps/openfit/db/seed.ts:80-93` and stores `equipmentId: null` for `null` entries (`apps/openfit/db/seed.ts:245-247`):

| Equipment Value | Count | % of 873 | Notes |
|---|---:|---:|---|
| `barbell` | 170 | 19.5% | Includes 3 misclassified EZ-bar / Smith exercises |
| `dumbbell` | 123 | 14.1% | Includes heavy bilateral/alternating curl & tricep duplication |
| `other` | 122 | 14.0% | Catch-all dumping ground spanning 11 distinct gear families |
| `body only` | 111 | 12.7% | Overlaps `null`; 44 entries actually require gear or a partner |
| `cable` | 81 | 9.3% | Generally clean; some naming & muscle errors |
| `null` | 77 | 8.8% | 62 of 77 are `stretching`; 14 require wall/bench/bar/partner |
| `machine` | 67 | 7.7% | Conflates selectorized, plate-loaded leverage, Smith machine, and cardio machines |
| `kettlebells` | 53 | 6.1% | Pluralized unlike `barbell`/`dumbbell`; 39 are clean/jerk/snatch/press variants |
| `bands` | 20 | 2.3% | Missing 2 band exercises stuck in `other`; 16 are mirror lifts |
| `medicine ball` | 17 | 1.9% | 15 are plyo throws (many partner-only); includes `Weighted Crunches` |
| `exercise ball` | 12 | 1.4% | Stability/novelty cluster (`Hug A Ball`, `Pyramid`, `Downward Facing Balance`) |
| `foam roll` | 11 | 1.3% | Missing 3 `-SMR` entries stuck in `other` (`Anterior Tibialis-SMR`, `Foot-SMR`, `Neck-SMR`) |
| `e-z curl bar` | 9 | 1.0% | Includes `Bodyweight Flyes`; misses 2 EZ-bar moves stuck in `barbell` |
| **Total** | **873** | **100.0%** | |

#### Exact Breakdown of All 122 `"other"` Equipment Exercises

Every one of the 122 `"other"` rows was inspected via its instructions and assigned to a mutually exclusive actual-equipment bucket:

| Actual Equipment Needed | Count | % of 122 | Representative Examples (Exact Seed Names) |
|---|---:|---:|---|
| **Plyo box / Bench / Step / Hyperextension bench** | 20 | 16.4% | `Front Box Jump`, `Box Jump (Multiple Response)`, `Lateral Box Jump`, `Linear Depth Jump`, `Hyperextensions (Back Extensions)`, `Weighted Bench Dip`, `Weighted Squat`, `On-Your-Back Quad Stretch` |
| **Strongman implements** (stones, yoke, tire, log, keg, sandbag, axle, rickshaw, farmer's handles, car, wheel, circus bell) | 16 | 13.1% | `Farmer's Walk`, `Tire Flip`, `Yoke Walk`, `Log Lift`, `Atlas Stones`, `Sandbag Load`, `Keg Load`, `Axle Deadlift`, `Car Deadlift`, `Conan's Wheel`, `Circus Bell` |
| **Stretching strap / Band / Dowel / Broomstick / Roller** *(incl. misclassified `bands` & `foam roll`)* | 15 | 12.3% | `Seated Band Hamstring Curl`, `Weighted Sit-Ups - With Bands`, `Anterior Tibialis-SMR`, `Foot-SMR`, `Neck-SMR`, `IT Band and Glute Stretch`, `Round The World Shoulder Stretch`, `Standing Hamstring and Calf Stretch` |
| **Weight plate / Specialty bar / Chains / Harness** | 14 | 11.5% | `Trap Bar Deadlift`, `Front Plate Raise`, `Plate Pinch`, `Plate Twist`, `Svend Press`, `Wrist Roller`, `Seated Head Harness Neck Resistance`, `Chain Press`, `Chain Handle Extension` |
| **Conditioning & specialty gear** (ab wheel, battle ropes, jump/climbing rope, heavy bag, sledgehammer, sliders, bike, skates, balance board) | 11 | 9.0% | `Ab Roller`, `Battling Ropes`, `Rope Jumping`, `Rope Climb`, `Platform Hamstring Slides`, `Sledgehammer Swings`, `Heavy Bag Thrust`, `Bicycling`, `Skating`, `Balance Board`, `London Bridges` |
| **Sled / Prowler** | 10 | 8.2% | `Sled Push`, `Prowler Sprint`, `Backward Drag`, `Sled Drag - Harness`, `Sled Row`, `Sled Reverse Flye`, `Sled Overhead Triceps Extension`, `Bear Crawl Sled Drags` |
| **Pull-up bar / Chin-up bar** | 9 | 7.4% | `Weighted Pull Ups`, `Band Assisted Pull-Up`, `One Arm Chin-Up`, `Mixed Grip Chin`, `Gironda Sternum Chins`, `Rocky Pull-Ups/Pulldowns`, `Side To Side Chins`, `Bodyweight Mid Row`, `One Handed Hang` |
| **Gymnastic rings / Suspension straps (TRX)** | 9 | 7.4% | `Ring Dips`, `Muscle Up`, `Kipping Muscle Up`, `Suspended Row`, `Suspended Push-Up`, `Suspended Fallout`, `Suspended Split Squat`, `Suspended Reverse Crunch`, `Inverted Row with Straps` |
| **Partner / Chair / Machine / Pure Bodyweight** *(misclassified as `other`)* | 8 | 6.6% | `Donkey Calf Raises` (literal machine!), `Standing Biceps Stretch` (zero gear!), `Behind Head Chest Stretch` (partner), `Lying Hamstring` (partner), `Lying Bent Leg Groin` (partner), `Overhead Lat` (partner), `Chair Leg Extended Stretch`, `Chair Upper Body Stretch` |
| **Cones / Hurdles** (agility & plyo) | 7 | 5.7% | `Hurdle Hops`, `Front Cone Hops (or hurdle hops)`, `Lateral Cone Hops`, `Side Hop-Sprint`, `Single-Cone Sprint Drill`, `Single-Leg Hop Progression`, `Single-Leg Lateral Hop` |
| **Dip bars / Parallel bars / Captain's chair** | 3 | 2.5% | `Dips - Chest Version`, `Parallel Bar Dip`, `Knee/Hip Raise On Parallel Bars` |
| **Total** | **122** | **100.0%** | |

> **Key equipment inconsistency:** The exact same apparatus is split across 2–3 different equipment values:
> - **Pull-up bar** appears under `body only` (`Pullups`, `Chin-Up`, `Hanging Leg Raise`, `V-Bar Pullup`), `other` (`Weighted Pull Ups`, `Band Assisted Pull-Up`, `One Arm Chin-Up`, `Mixed Grip Chin`), and `null` (`Scapular Pull-Up`).
> - **Parallel bars** appear under `other` (`Dips - Chest Version`, `Parallel Bar Dip`) and `body only` (`Dips - Triceps Version`).
> - **Foam roll / SMR** appears under `foam roll` (11 exercises) and `other` (3 exercises: `Anterior Tibialis-SMR`, `Foot-SMR`, `Neck-SMR`).
> - **Bands** appear under `bands` (20 exercises) and `other` (`Seated Band Hamstring Curl`, `Weighted Sit-Ups - With Bands`).

#### Exact Breakdown of the `null` (77) vs. `"body only"` (111) Split

Both `null` and `"body only"` represent unequipped/bodyweight movements in upstream `free-exercise-db`, split primarily by category (`62/77` of `null` are `stretching`; `75/111` of `body only` are `strength`), with significant gear leakage in both:

| Actual Requirement | `equipment: null` (n=77) | `equipment: "body only"` (n=111) | Combined (n=188) | Concrete Examples |
|---|---:|---:|---:|---|
| **Pure bodyweight** (floor or standing, zero equipment) | 63 (81.8%) | 67 (60.4%) | 130 (69.1%) | `null`: `Bodyweight Walking Lunge`, `Child's Pose`, `Mountain Climbers`, `World's Greatest Stretch` · `body only`: `Bodyweight Squat`, `Pushups`, `Plank`, `Dead Bug`, `Air Bike` |
| **Bench, box, or chair** | 4 (5.2%) | 19 (17.1%) | 23 (12.2%) | `null`: `Decline Push-Up`, `Chair Lower Back Stretch`, `Spinal Stretch`, `Standing Gastrocnemius Calf Stretch` · `body only`: `Bench Dips`, `Bench Jump`, `Decline Crunch`, `Incline Push-Up` (5 variants), `Step-up with Knee Raise`, `Flat Bench Lying Leg Raise` |
| **Partner required** | 3 (3.9%) | 8 (7.2%) | 11 (5.9%) | `null`: `Prone Manual Hamstring`, `Adductor/Groin`, `Seated Hamstring` · `body only`: `Lying Glute`, `Lying Prone Quadriceps`, `Seated Biceps`, `Overhead Triceps`, `Hyperextensions With No Hyperextension Bench` |
| **Pull-up bar / bar in rack** | 2 (2.6%) | 9 (8.1%) | 11 (5.9%) | `null`: `Inverted Row`, `Scapular Pull-Up` · `body only`: `Pullups`, `Chin-Up`, `Hanging Leg Raise`, `Hanging Pike`, `Gorilla Chin/Crunch`, `Body Tricep Press`, `V-Bar Pullup`, `Wide-Grip Rear Pull-Up`, `Wind Sprints` |
| **Wall, doorway, or vertical support** | 5 (6.5%) | 3 (2.7%) | 8 (4.3%) | `null`: `Calf Stretch Hands Against Wall`, `One Arm Against Wall`, `Linear Acceleration Wall Drill` · `body only`: `Handstand Push-Ups`, `Standing Hip Circles`, `Leg Lift` |
| **Dumbbell / exercise ball / towel / machine pad** | 0 (0.0%) | 4 (3.6%) | 4 (2.1%) | `body only`: `Close-Grip Push-Up off of a Dumbbell`, `Crunch - Legs On Exercise Ball`, `Natural Glute Ham Raise` (uses lat pulldown or preacher pad), `Standing Towel Triceps Extension` |
| **Parallel dip bars** | 0 (0.0%) | 1 (0.9%) | 1 (0.5%) | `body only`: `Dips - Triceps Version` |
| **Total** | **77** | **111** | **188** | |

#### Equipment Misclassifications Inside Named Categories

Even outside `other`, `null`, and `body only`, named equipment buckets contain blatant mismatches:
- `Bodyweight Flyes` -> `equipment: "e-z curl bar"` (instructs rolling two loaded EZ bars across the floor!).
- `Close-Grip EZ Bar Curl` & `Decline EZ Bar Triceps Extension` -> `equipment: "barbell"` (should be `e-z curl bar`).
- `Smith Incline Shoulder Raise` -> `equipment: "barbell"` (instruction: *"Place an incline bench underneath the smith machine"*).
- `Chair Squat` & `Lunge Sprint` -> `equipment: "machine"` (both are Smith machine exercises with misleading names that hide "Smith Machine").
- `Weighted Crunches` -> `equipment: "medicine ball"` (generic weighted crunch locked to a medicine ball).
- `Donkey Calf Raises` -> `equipment: "other"` (instruction: *"For this exercise you will need access to a donkey calf raise machine"*).

---

### 1.2 Muscle Group Taxonomy, Imbalances & Misclassifications

OpenFit inherits 17 muscle groups from `free-exercise-db` (`apps/openfit/db/seed.ts:95-113`):

| Muscle Group | Primary | % of 873 | Secondary | Total Mentions | Primary-to-Secondary Ratio |
|---|---:|---:|---:|---:|---:|
| `quadriceps` | 148 | 17.0% | 82 | 230 | 1.80× |
| `shoulders` | 127 | 14.5% | 209 | 336 | 0.61× |
| `abdominals` | 93 | 10.7% | 56 | 149 | 1.66× |
| `chest` | 84 | 9.6% | 63 | 147 | 1.33× |
| `hamstrings` | 79 | 9.0% | 201 | 280 | 0.39× |
| `triceps` | 71 | 8.1% | 147 | 218 | 0.48× |
| `biceps` | 53 | 6.1% | 74 | 127 | 0.72× |
| `lats` | 38 | 4.4% | 56 | 94 | 0.68× |
| `middle back` | 34 | 3.9% | 64 | 98 | 0.53× |
| `calves` | 28 | 3.2% | 181 | 209 | 0.15× |
| `lower back` | 27 | 3.1% | 104 | 131 | 0.26× |
| `forearms` | 25 | 2.9% | 94 | 119 | 0.27× |
| `glutes` | 22 | 2.5% | 220 | 242 | 0.10× |
| `traps` | 15 | 1.7% | 82 | 97 | 0.18× |
| `adductors` | 13 | 1.5% | 41 | 54 | 0.32× |
| `neck` | 8 | 0.9% | 1 | 9 | 8.00× |
| `abductors` | 8 | 0.9% | 35 | 43 | 0.23× |

#### Structural & Biomechanical Muscle Defects

1. **Single-primary-muscle schema constraint (`100%` of rows):** Upstream `schema.json` defined `primaryMuscles.items` as a 1-element array tuple mirroring Bodybuilding.com's single "Main Muscle Worked" dropdown. Consequently, multi-muscle compounds (e.g., `Barbell Deadlift`, `Clean and Jerk`, `Farmer's Walk`, `Rowing, Stationary`) are forced into an arbitrary single primary muscle.
2. **Severe glute under-representation (`22` primary, `2.5%`):** Of the 22 exercises listing `glutes` as primary, **7 are stretches or foam rolls** (`Ankle On The Knee`, `Knee Across The Body`, `Lying Glute`, `One Knee To Chest`, `Piriformis-SMR`, `Seated Glute`, plus `Downward Facing Balance`) and **1 is misclassified** (`Flutter Kicks`), leaving only **14 glute-primary strength/powerlifting/olympic exercises** in an 873-exercise database!
3. **9 Primary + Secondary Self-Overlap Bugs:** Nine exercises list the **exact same muscle** in both `primaryMuscles` and `secondaryMuscles`:
   - `All Fours Quad Stretch` (`quadriceps`)
   - `Barbell Step Ups` (`quadriceps`)
   - `Bent-Arm Barbell Pullover` (`lats`)
   - `Clean and Press` (`shoulders`)
   - `Hurdle Hops` (`hamstrings`)
   - `Kneeling Hip Flexor` (`quadriceps`)
   - `Snatch Deadlift` (`hamstrings`)
   - `Split Snatch` (`hamstrings`)
   - `Upper Back Stretch` (`middle back`)
4. **Coarse/missing anatomical groupings:**
   - `shoulders` conflates anterior, lateral, and posterior deltoids plus rotator cuff (127 primary rows—making rear-delt filtering impossible).
   - `abdominals` conflates rectus abdominis, obliques, and deep stabilizers; `hip flexors` does not exist (forcing `Kneeling Hip Flexor` and `Standing Hip Flexors` into `quadriceps`).
   - `middle back` vs. `lats` vs. `traps` boundaries are erratic: `One Arm Chin-Up` and `Mixed Grip Chin` are `middle back` (while `Chin-Up` and `Pullups` are `lats`); `Inverted Row` is `middle back` while `Leverage Iso Row` and `Shotgun Row` are `lats`.
   - No `cardio` / `full body` designation, forcing **13 of 14 cardio exercises** (`Rowing, Stationary`, `Rope Jumping`, `Elliptical Trainer`, `Running, Treadmill`, `Bicycling`, `Skating`, etc.) to list `quadriceps` as their sole primary muscle.
5. **Glaring Biomechanical Misclassifications (Spot-Checked Direct Evidence):**
   - **9 horizontal chest presses list `triceps` as primary (instead of `chest`):** `Bench Press - Powerlifting`, `Bench Press with Chains`, `Board Press`, `Floor Press`, `Dumbbell Floor Press`, `Floor Press with Chains`, `One Arm Floor Press`, `Pin Presses`, `Reverse Band Bench Press`.
   - **Deadlift primary muscles are split 3 contradictory ways across 24 deadlifts:** `Barbell Deadlift`, `Deficit Deadlift`, `Axle Deadlift`, `Deadlift with Bands/Chains`, `Reverse Band Deadlift` -> `lower back`; `Sumo Deadlift`, `Clean Deadlift`, `Snatch Deadlift`, `Romanian Deadlift` -> `hamstrings`; `Trap Bar Deadlift`, `Car Deadlift`, `Rickshaw Deadlift`, `Leverage Deadlift`, `Cable Deadlifts` -> `quadriceps` (and **0** list `glutes` as primary).
   - **Plyometric jumps misassigned to `hamstrings` / `adductors`:** `Front Box Jump`, `Box Jump (Multiple Response)`, `Box Skip`, `Hurdle Hops`, `Knee Tuck Jump` -> `hamstrings`; `Lateral Box Jump`, `Lateral Bound`, `Lateral Cone Hops`, `Carioca Quick Step` -> `adductors`.
   - **Olympic lifts contradictory:** `Snatch` & `Snatch from Blocks` -> `quadriceps`, while `Power Snatch`, `Hang Snatch`, `Split Snatch`, `Muscle Snatch` -> `hamstrings`; `Clean` & `Power Clean` -> `hamstrings`, while `Hang Clean`, `Split Clean`, `Clean Pull`, `Clean from Blocks` -> `quadriceps`.
   - **Outright wrong muscle tags:** `Cable Hip Adduction` -> `quadriceps` (instead of `adductors`); `Flutter Kicks` -> `glutes` (prone bench kickback misnamed flutter kicks); `Lower Back Curl` -> `abdominals`; `Rear Leg Raises` -> `quadriceps`; `Intermediate Groin Stretch` -> `hamstrings`; `Overhead Stretch` & `Seated Overhead Stretch` -> `abdominals`; `Prowler Sprint` -> `hamstrings`.

---

### 1.3 Category, Force, Mechanic & Level Cross-Tab Audit

| Category | Total | % | Beginner | Interm. | Expert | Push | Pull | Static | Force `null` | Compound | Isolation | Mech `null` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `strength` | 581 | 66.6% | 365 | 190 | 26 | 270 | 296 | 8 | 7 | 327 | 250 | 4 |
| `stretching` | 123 | 14.1% | 82 | 29 | 12 | 7 | 20 | 94 | 2 | 11 | 45 | 67 |
| `plyometrics` | 61 | 7.0% | 57 | 4 | 0 | 48 | 9 | 1 | 3 | 58 | 0 | 3 |
| `powerlifting` | 38 | 4.4% | 3 | 28 | 7 | 24 | 14 | 0 | 0 | 37 | 1 | 0 |
| `olympic weightlifting` | 35 | 4.0% | 2 | 23 | 10 | 13 | 22 | 0 | 0 | 35 | 0 | 0 |
| `strongman` | 21 | 2.4% | 6 | 13 | 2 | 6 | 10 | 1 | 4 | 20 | 1 | 0 |
| `cardio` | 14 | 1.6% | 8 | 6 | 0 | 1 | 0 | 0 | 13 | 1 | 0 | 13 |
| **Total** | **873** | **100%** | **523 (59.9%)** | **293 (33.6%)** | **57 (6.5%)** | **369** | **371** | **104** | **29** | **489** | **297** | **87** |

#### Systematic Classification Defects

1. **Category leakage & arbitrary discipline boundaries:**
   - **`powerlifting` (38)** is not the Big 3—`Barbell Bench Press - Medium Grip`, `Barbell Squat`, and `Barbell Deadlift` are all in `strength`, whereas `Barbell Hip Thrust`, `Barbell Glute Bridge`, `Hip Lift with Band`, `Glute Ham Raise`, `Good Morning`, `Floor Press`, `Dumbbell Floor Press`, and `Kneeling Squat` are in `powerlifting`.
   - **`olympic weightlifting` (35)** contains `Romanian Deadlift from Deficit` and `Wide Stance Stiff Legs`, while `Power Clean` and `Squat Jerk` sit in `strength`.
   - **`stretching` (123)** contains **11 active strength/core/dynamic exercises**: `Superman`, `Stomach Vacuum`, `Scissor Kick`, `Toe Touchers`, `Lower Back Curl`, `Frog Hops`, `Split Squats` (actually jumping lunges!), `Sit Squats`, `Front Leg Raises`, `Rear Leg Raises`, and `Side Leg Raises`.
   - **`plyometrics` (61)** contains `Isometric Chest Squeezes` (a static isometric hold!) and `Mountain Climbers` (conditioning/core).
   - **`cardio` (14)** is severely starved (1.6% of catalog) and includes `Skating` and `Prowler Sprint` while `Battling Ropes` sits in `strength` and `Sled Push` sits in `strongman`.

2. **`force` gaps (`29 null`) & direction errors:**
   - Of the 29 `force: null` exercises: 13 are `cardio` (sensible—cyclic conditioning isn't push/pull), 4 are `strongman` loaded carries (`Farmer's Walk`, `Yoke Walk`, `Rickshaw Carry`, `Conan's Wheel`—loaded carries are static/locomotion, not push/pull), 3 are `plyometrics` (`Carioca Quick Step`, `Linear Acceleration Wall Drill`, `Moving Claw Series`), 2 are `stretching`, and **7 are ordinary `strength` lifts** with unambiguously missing values: `Band Assisted Pull-Up` (pull), `Incline Inner Biceps Curl` (pull), `Push-Up Wide` (push), `Smith Machine Decline Press` (push), `Single Dumbbell Raise` (push), `Internal Rotation with Band` (pull), and `Balance Board` (static).
   - **Wrong force values:** `Butterfly` (pec deck) is labeled `force: "pull"` even though its own instruction reads *"Push the handles together slowly"*.

3. **`mechanic` gaps (`87 null`) & inconsistencies:**
   - 67 `stretching` and 13 `cardio` rows have `mechanic: null` (while 56 other stretches are arbitrarily tagged `compound` or `isolation`).
   - **7 active strength/plyo rows** have `mechanic: null`: `Double Kettlebell Windmill`, `Kettlebell Figure 8`, `Reverse Hyperextension`, `Side Bridge`, `Carioca Quick Step`, `Kneeling Arm Drill`, and `Single-Cone Sprint Drill`.
   - **Contradictory identical pairs:** `Seated Flat Bench Leg Pull-In` is `compound` while its verbatim clone `Seated Leg Tucks` is `isolation`; `Natural Glute Ham Raise` is `compound` while `Floor Glute-Ham Raise` is `isolation`; `3/4 Sit-Up` and `Air Bike` are `compound` while `Ab Crunch Machine` is `isolation`.

4. **`level` is heavily skewed and practically unusable (`523 beginner / 293 intermediate / 57 expert`):**
   - **93.4% of plyometrics (57/61)** are labeled `beginner` with **0 `expert`**—including high-impact depth jumps (`Depth Jump Leap`, `Linear Depth Jump`, `Incline Push-Up Depth Jump`), `Hurdle Hops`, and `Box Jump (Multiple Response)`.
   - **12 simple partner stretches are labeled `expert` (21.1% of all `expert` exercises!):** `Behind Head Chest Stretch`, `Lying Bent Leg Groin`, `Lying Crossover`, `Lying Glute`, `Lying Hamstring`, `Lying Prone Quadriceps`, `Overhead Lat`, `Overhead Triceps`, `Seated Biceps`, `Seated Front Deltoid`, `Seated Glute`, and `Seated Hamstring`.
   - **Absurd strength/Olympic inversions:** `Muscle Up`, `Kipping Muscle Up`, `Snatch`, `Split Jerk`, `Clean`, `Barbell Deadlift`, and `Ring Dips` are only `intermediate`, while `Barbell Squat To A Bench`, `Front Barbell Squat`, `Hanging Leg Raise`, `Push Press` (0 instructions!), and `Mixed Grip Chin` are `expert`. `Handstand Push-Ups` is `expert` while `Pistol` variants split between `intermediate` (Smith) and `expert` (KB).

---

### 1.4 Instruction Quality & Naming Defects

#### Instruction Quality Diagnostics

| Defect Metric | Exact Count | Concrete Evidence / Examples |
|---|---:|---|
| **Zero instructions (`instructions.length === 0`)** | **5** | `Iron Cross`, `One-Arm Kettlebell Swings`, `Push Press`, `Side Bridge`, `Side Jackknife` |
| **Empty-string steps inside `instructions[]`** | **2** | `Barbell Squat To A Bench` (step 1 = `""`), `Clean` (step 1 = `""`) |
| **Single-step instructions (`length === 1`)** | **10** | `Face Pull`, `Bicycling`, `One-Arm Kettlebell Row`, `One Handed Hang`, `Two-Arm Kettlebell Jerk`, `Shoulder Raise`, `Shoulder Stretch`, `Tricep Side Stretch`, `Triceps Stretch`, `Upper Back Stretch` |
| **Verbose essays (`≥ 150 words`)** | **220** (25.2%) | Median = **106 words** (`p75=150`, `p90=193`, `p95=220`). **75 exercises ≥ 200 words**; **25 ≥ 250 words**. Longest: `Power Clean` (**580 words / 24 steps**), `Clean and Jerk` (**445 words / 8 steps**), `Speed Squats` (347), `Zercher Squats` (346), `Front Barbell Squat` (337). |
| **Bodybuilding.com boilerplate prose** | **640** (73.3%) | `"starting position"` in **640 (73.3%)**; `"breathe/inhale/exhale"` in **360 (41.2%)**; `"recommended amount of repetitions"` in **279 (32.0%)**; inline `"Tip:"` in **221 (25.3%)**; `"Note:"` in **36 (4.1%)**; `"Caution:"` in **4**. |
| **100% verbatim identical instruction blocks** | **2 pairs (4 rows)** | `Hammer Grip Incline DB Bench Press` == `Incline Dumbbell Bench With Palms Facing In`; `Seated Flat Bench Leg Pull-In` == `Seated Leg Tucks`. (55 additional groups share identical first steps.) |
| **Scrape corruption (`ring-3` HTML/token artifact)** | **4** | `Bench Press - Powerlifting`, `Bench Press with Chains`, `Reverse Band Bench Press` (*"cover the ring-3 on the bar"*), `Ring Dips` (*"Grip a ring-3 in each hand"*). |
| **Spelling, grammar & punctuation typos** | **30+ rows** | `exerise` (`Quick Leap`), `Being by/in` (`Split Squats`, `Standing Hamstring and Calf Stretch`), `You feet/hands` (8 rows, e.g., `Axle Deadlift`, `Deficit Deadlift`), `should width` (`Front Box Jump`), `dumbell` (2 rows), `zurcher` (`Conan's Wheel`), `incline an bench` (2 rows), `seating or standing` (`Isometric Chest Squeezes`), `in top of` (`Hanging Leg Raise`), `to to` (`Speed Band Overhead Triceps`), space before period (6 rows), missing space after period (4 rows, including `Alternate Incline Dumbbell Curl`). |

#### Naming Inconsistencies Across All 873 Exercises

- **Compound-word spelling chaos:**
  - Pull-up: `Pull-Up` (4) vs. `Pullup` (2: `Pullups`, `V-Bar Pullup`) vs. `Pull Up` (1: `Weighted Pull Ups`).
  - Push-up: `Push-Up` (17) vs. `Pushup` (3: `Pushups`, `Plyo Kettlebell Pushups`, `Pushups (Close and Wide Hand Positions)`) vs. `Push Up` (1: `Push Up to Side Plank`).
  - Unilateral prefixes: `One-Arm` (41) vs. `One Arm` (9) vs. `Single-Arm` (4); `Single-Leg` / `Single Leg` (9) vs. `One-Leg` / `One Leg` (2); `Alternate` (5) vs. `Alternating` (11).
  - Muscle & movement spelling: `Triceps` (37) vs. `Tricep` (6); `Biceps` (6) vs. `Bicep` (3); `Flye/Flyes` (13) vs. `Fly` (1: `Cable Rear Delt Fly`).
- **Punctuation & syntax sprawl:**
  - **29** space-hyphen-space suffixes (`Barbell Bench Press - Medium Grip`, `Bench Press - With Bands`), plus **1** broken spacing (`Dumbbell Tricep Extension -Pronated Grip`).
  - **15** parenthetical qualifiers (`Pushups (Close and Wide Hand Positions)`, `Box Jump (Multiple Response)`, `Iron Crosses (stretch)`).
  - **8** slash names (`3/4 Sit-Up`, `90/90 Hamstring`, `Adductor/Groin`, `Bradford/Rocky Presses`, `Gorilla Chin/Crunch`, `Knee/Hip Raise On Parallel Bars`, `Rocky Pull-Ups/Pulldowns`, `Trail Running/Walking`).
  - **5** inverted comma cardio names (`Bicycling, Stationary`, `Jogging, Treadmill`, `Rowing, Stationary`, `Running, Treadmill`, `Walking, Treadmill`).
  - **13** jargon `-SMR` suffixes (`Brachialis-SMR`, `Iliotibial Tract-SMR`).
  - Inconsistent equipment placement & abbreviation: `Hammer Grip Incline DB Bench Press` (uses `DB`), `Dumbbell` (90) vs. `Dumbbells` (1: `Split Squat with Dumbbells`), `Barbell` prefix vs. infix vs. omitted (`Preacher Curl` is barbell; `Hack Squat` is machine; `Goblet Squat` is kettlebell; `Butterfly` is machine).

---

## 2. Redundancy & Filler Clusters and Curated Catalog Sizing

### 2.1 Quantified Redundancy & Filler Clusters

Many clusters overlap across dimensions (e.g., partner stretches appear in both stretching and partner rows); exact individual cluster counts are shown first, followed by a mutually exclusive disposition across all 873 rows.

| # | Redundancy / Filler Cluster | Exact Count | Representative Examples |
|---|---|---:|---|
| 1 | **Stretching & Mobility bloat** (`category: "stretching"`) | **123** | Includes **14** foam-roll/SMR rows (`Brachialis-SMR`, `Foot-SMR`), **13** partner stretches (`Seated Biceps`, `Lying Glute`), **11** misclassified strength/core moves, and dozens of obscure static stretches (`Looking At Ceiling`, `One Half Locust`, `The Straddle`, `Hug A Ball`, `Pyramid`, `Elbows Back`). |
| 2 | **Abdominal / crunch / sit-up bloat** (`primary: "abdominals"`) | **93** | 81 in `strength` + 11 in `stretching` + 1 in `plyometrics`. Includes `Spell Caster`, `Cable Judo Flip`, `Otis-Up`, `Cocoons`, `Bottoms Up`, `Butt-Ups`, `Gorilla Chin/Crunch`, `Janda Sit-Up`, `3/4 Sit-Up`, `Frog Sit-Ups`, `Alternate Heel Touchers`, `Wind Sprints`, `Bosu Ball Cable Crunch With Side Bends`. |
| 3 | **Tricep extension / press micro-variants** (`primary: "triceps"`) | **71** | 58 in `strength` + 12 in `powerlifting` + 1 in `stretching`. Includes a 4-way permutation (`Seated/Standing Bent-Over One-Arm/Two-Arm Dumbbell Triceps Extension`), plus `One Arm Pronated/Supinated Dumbbell Triceps Extension`, `Standing Towel Triceps Extension`, `Sled Overhead Triceps Extension`, `Speed Band Overhead Triceps`. |
| 4 | **`One-Arm` / `Single-Arm` / `Alternate` / `Alternating` mirrors** | **70** | `Alternate Hammer Curl` vs. `Hammer Curls`, `Alternate Incline Dumbbell Curl` vs. `Incline Dumbbell Curl`, `Dumbbell Alternate Bicep Curl` vs. `Dumbbell Bicep Curl`, `Alternating Floor Press`, `Alternating Kettlebell Press`, `Standing Alternating Dumbbell Press`. |
| 5 | **Plyometric cone / hurdle / sprint / med-ball throw bloat** (`category: "plyometrics"`) | **61** | **15** medicine-ball throw variants (`Chest Push from 3 point stance`, `Chest Push (single response)`, `Chest Push (multiple response)`, `Chest Push with Run Release`, `Return Push from Stance`, `Supine One-Arm/Two-Arm Overhead Throw`), **25** cone/hurdle/sprint/skip drills (`Moving Claw Series`, `Linear 3-Part Start Technique`, `Single-Cone Sprint Drill`, `Carioca Quick Step`, `Box Skip`, `Single Leg Butt Kick`). |
| 6 | **Kettlebell clean / jerk / snatch / novelty bloat** (`equipment: "kettlebells"`) | **53** | **39** clean/jerk/snatch/press permutations (`Double Kettlebell Jerk` vs. `Two-Arm Kettlebell Jerk`, `Alternating Hang Clean` vs. `Double Kettlebell Alternating Hang Clean`, `Open Palm Kettlebell Clean` vs. `One-Arm Open Palm Kettlebell Clean`, `One-Arm Kettlebell Para Press`, `One-Arm Kettlebell Military Press To The Side`) + novelty (`Kettlebell Pirate Ships`, `Kettlebell Figure 8`, `Lunge Pass Through`, `Plyo Kettlebell Pushups`). |
| 7 | **Bicep curl micro-variants** (`primary: "biceps"` + curl) | **50** | `Incline Dumbbell Curl`, `Alternate Incline Dumbbell Curl`, `Incline Inner Biceps Curl`, `Flexor Incline Dumbbell Curls`, `Dumbbell Prone Incline Curl`, `Standing One-Arm Dumbbell Curl Over Incline Bench`, `Seated Dumbbell Inner Biceps Curl`, `Standing Inner-Biceps Curl`, `Lying High Bench Barbell Curl`, `Barbell Curls Lying Against An Incline`, `Seated Close-Grip Concentration Barbell Curl`. |
| 8 | **Olympic weightlifting sub-phase drills** (`category: "olympic weightlifting"`) | **35** | `Rack Delivery`, `Heaving Snatch Balance`, `Jerk Balance`, `Jerk Dip Squat`, `Clean Shrug`, `Snatch Shrug`, `Hang Snatch - Below Knees`, `Hang Clean - Below the Knees`, `Snatch from Blocks`, `Clean from Blocks`, `Power Clean from Blocks`, `Power Snatch from Blocks`, `Frankenstein Squat`, `Kneeling Jump Squat`. |
| 9 | **Westside / equipped powerlifting specialty variants** | **34** | Chains, bands, reverse bands, boards, pins, and speed variants (`Reverse Band Power Squat`, `Reverse Band Sumo Deadlift`, `Reverse Band Bench Press`, `Bench Press with Chains`, `Floor Press with Chains`, `Chain Handle Extension`, `Chain Press`, `Hanging Bar Good Morning`, `Good Morning off Pins`, `Speed Box Squat`). |
| 10 | **Partner-required exercises** (stretches, throws, manual lifts) | **30** | 13 partner stretches (12 rated `expert`), 11 partner med-ball throws, plus `Prone Manual Hamstring`, `Standing Towel Triceps Extension`, `Board Press`, `One Arm Floor Press`, `Standing Palms-Up Barbell Behind The Back Wrist Curl`, `Weighted Bench Dip` (3 additional rows mention partners optionally). |
| 11 | **Smith Machine mirror rows & Push-Up micro-variants** | **22** / **21** | 22 Smith rows (`Smith Machine Pistol Squat`, `Smith Machine Hang Power Clean`, `Smith Machine Leg Press`, `Chair Squat`, `Lunge Sprint`, `Decline Smith Press` + `Smith Machine Decline Press`); 21 push-up rows including 5 incline variants (`Incline Push-Up`, `Medium`, `Wide`, `Close-Grip`, `Reverse Grip`) and `Pushups (Close and Wide Hand Positions)`. |
| 12 | **Forearm / wrist-curl bloat** (`primary: "forearms"`) | **25** | **14** distinct wrist-curl permutations (`Palms-Down`/`Palms-Up` × `Barbell`/`Dumbbell`/`Cable` × `Over A Bench`/`Seated`/`Standing Behind The Back`/`One-Arm`/`Two-Arm`). |
| 13 | **Strongman specialty apparatus, Band mirrors, Exercise ball / BOSU & Sled novelty** | **15** / **16** / **14** / **6** | Strongman (`Car Deadlift`, `Conan's Wheel`, `Circus Bell`, `Power Stairs`, `Atlas Stone Trainer`, `Rickshaw Carry/Deadlift`, `Crucifix`); Band mirrors (`Bench Press - With Bands`, `Squats - With Bands`, `Band Skull Crusher`, `Calf Raises - With Bands`); Ball/BOSU (`Hug A Ball`, `Pyramid`, `Downward Facing Balance`, `Bosu Ball Cable Crunch With Side Bends`); Sled novelty (`Sled Overhead Triceps Extension`, `Sled Reverse Flye`, `Sled Overhead Backward Walk`). |

#### 15 Verified Exact / Near-Duplicate Groups (31 Exercises -> 15 Canonical Entries)

1. `Hammer Grip Incline DB Bench Press` == `Incline Dumbbell Bench With Palms Facing In` *(100% verbatim identical instructions)*
2. `Seated Flat Bench Leg Pull-In` == `Seated Leg Tucks` *(100% verbatim identical instructions; conflicting `mechanic`)*
3. `Decline Smith Press` ≈ `Smith Machine Decline Press` *(one has `force: null`)*
4. `Cable Rope Overhead Triceps Extension` ≈ `Triceps Overhead Extension with Rope`
5. `Calf Press` ≈ `Calf Press On The Leg Press Machine`
6. `One-Arm Long Bar Row` ≈ `Bent Over One-Arm Long Bar Row`
7. `Double Kettlebell Jerk` ≈ `Two-Arm Kettlebell Jerk`
8. `Alternating Hang Clean` ≈ `Double Kettlebell Alternating Hang Clean` *(both kettlebells, identical step 1)*
9. `Open Palm Kettlebell Clean` ≈ `One-Arm Open Palm Kettlebell Clean`
10. `Dips - Triceps Version` ≈ `Parallel Bar Dip` *(one `body only`, one `other`)*
11. `Front Box Jump` ≈ `Box Jump (Multiple Response)`
12. `Scissors Jump` ≈ `Split Jump` *(near-identical instructions)*
13. `Stairmaster` ≈ `Step Mill` *(both stair climbers)*
14. `Natural Glute Ham Raise` ≈ `Floor Glute-Ham Raise` *(both bodyweight Nordic hamstring curls)*
15. `Barbell Squat` ≈ `Barbell Full Squat` ≈ `Olympic Squat` *(3 overlapping back-squat entries)*

*(Additional near-duplicates worth consolidating during curation: `Neck Press` ≈ `Barbell Guillotine Bench Press`; `Incline Push-Up` ≈ `Incline Push-Up Medium`; `Front Barbell Squat` ≈ `Front Squat (Clean Grip)`.)*

---

### 2.2 Benchmarking & Curated Catalog Size Estimate

Modern training platforms converge on **lean, deeply curated built-in catalogs** paired with unlimited custom exercises rather than 900-row scraped encyclopedias:
- **Hevy:** **400+** built-in exercises, organized around clean equipment filters (`Barbell`, `Dumbbell`, `Machine`, `Cable`, `Bodyweight`, `Kettlebell`, `Resistance Band`, `Suspension Band`, `Plate`, `Other`) and clear muscle groups (`Upper Back`, `Lower Back`, `Lats`, `Chest`, `Shoulders`, `Biceps`, `Triceps`, `Forearms`, `Abdominals`, `Quadriceps`, `Hamstrings`, `Glutes`, `Calves`, `Adductors`, `Abductors`, `Traps`, `Neck`, `Cardio`, `Full Body`) with tracking types (`weight_reps`, `reps_only`, `duration`, `distance_duration`).
- **Strong:** **450+** built-in exercises with concise step-by-step instructions and standardized equipment tagging (`Barbell`, `Dumbbell`, `Machine`, `Cable`, `Bodyweight`, `Assisted Bodyweight`, `Weighted Bodyweight`, `Kettlebell`, `Resistance Band`, `Cardio`, `Duration`).
- **ExRx.net & NSCA (*Essentials of Strength Training and Conditioning*, 4th ed.):** Classify exercises by **Mechanics** (Compound / Multi-joint vs. Isolation / Single-joint), **Force / Movement Pattern** (Horizontal Push/Pull, Vertical Push/Pull, Knee-Dominant Squat, Hip-Dominant Hinge, Carry/Core/Rotation), and **Utility / Role** (Basic/Core/Structural/Power vs. Auxiliary/Assistance)—never by bloated unilateral/alternating permutations of the same exercise.

Running a deterministic, mutually exclusive triage across all **873 legacy exercises** gives a concrete baseline for OpenFit's curation:

| Mutually Exclusive Disposition (Legacy 873) | Count | % of 873 | What It Contains |
|---|---:|---:|---|
| **Core Keepers** (clean or light prose/naming polish) | **408** | 46.7% | Mainstream barbell, dumbbell, cable, machine, bodyweight, kettlebell, cardio, and mobility exercises (still includes ~100–140 optional curl/tricep/crunch/press micro-variants that a stricter pass can trim). |
| **Fix / Rename / Recategorize** (retained, schema repaired) | **126** | 14.4% | Valuable staples currently broken by `equipment: "other"` / `null`, missing `force`/`mechanic`/instructions, wrong category (`Barbell Hip Thrust`, `Superman`), or archaic names (`Split Squat with Dumbbells`, `Standing Low-Pulley Deltoid Raise`, `Reverse Machine Flyes`, `Natural Glute Ham Raise`). |
| **Merge / Deduplicate** (redundant copy of duplicate group) | **16** | 1.8% | Second/third copies from the 15 verified duplicate groups above (mapped via aliases/cutover redirects so existing user history never breaks). |
| **Prune Candidates** (first-pass filler removal) | **323** | 37.0% | 88 obscure/novelty/strongman-apparatus/BOSU gimmicks, 65 obscure static stretches, 33 Westside chains/bands/boards/pins, 32 niche cone/sprint/med-ball throw drills, 30 partner-required exercises, 19 Olympic sub-phase drills, 14 separate foam-roll/SMR rows, 12 KB clean/jerk/snatch permutations, 12 redundant wrist curls, 11 `Alternate/Alternating` mirror rows, 7 band-mirror rows. |
| **Total Legacy Audited** | **873** | **100.0%** | **534 surviving legacy exercises** after first-pass trim (or **~320–380** after second-pass arm/ab/shoulder micro-variant trim). |

**Recommended Target Curated Catalog Size for OpenFit:**
- **Tight Broad-Discipline Target (Recommended): ~380–450 built-in exercises** (~320–380 curated & repaired legacy exercises + ~55–75 verified modern staple additions).
  - Preserves all **8 training disciplines** required by map `#162` (strength/hypertrophy, bodyweight/calisthenics, powerlifting, Olympic weightlifting, kettlebell/functional/strongman, plyometrics, cardio/conditioning, core/mobility).
  - Matches Hevy (`400+`) and Strong (`450+`) in discoverability and signal-to-noise ratio.
  - Cuts bundled illustration count by **~50%** (e.g., ~420 exercises × 1–2 optimized illustrations instead of 873 × 2 raw JPEGs), directly supporting map `#162`'s **~15–25 MB** static asset budget.
- **Conservative Target (if retaining deeper specialty variants): ~500–560 built-in exercises** (~440–490 legacy + ~60–70 additions).

---

## 3. Verified Modern Staple Audit (All Disciplines)

Every staple below was verified programmatically against all 873 names and instructions in `apps/openfit/db/seedData/exercises.ts`.

### 3.1 Present Under Obscure/Legacy Names, Wrong Equipment, or Broken Metadata (20 High-Impact Staples)

Users searching modern fitness terminology fail to find these—or hit broken instructions/categories:

| Modern Staple Users Search For | Current Legacy Entry in `seedData/exercises.ts` | Exact Defect Found |
|---|---|---|
| **Bulgarian Split Squat** (DB / BB / Smith) | `Split Squat with Dumbbells`, `One Leg Barbell Squat`, `Smith Single-Leg Split Squat` | Zero entries contain `"Bulgarian"` or `"Rear-Foot Elevated"`; `Split Squats` (plural) is a jumping stretch! |
| **Standing Cable Lateral Raise** | `Standing Low-Pulley Deltoid Raise` | Archaic Bodybuilding.com name; users searching `"Cable Lateral Raise"` only find seated or bent-over variants. |
| **Reverse Pec Deck** | `Reverse Machine Flyes` | No `"Pec Deck"` or `"Rear Delt Machine"` alias. |
| **Pec Deck / Machine Chest Fly** | `Butterfly` | Archaic name AND misclassified as `force: "pull"`. |
| **Nordic Hamstring Curl** | `Natural Glute Ham Raise` (`body only`), `Floor Glute-Ham Raise` (`null`) | Zero entries contain `"Nordic"`; split into two duplicate entries with conflicting `equipment` and `mechanic`. |
| **Barbell Hip Thrust** / **Barbell Glute Bridge** | `Barbell Hip Thrust`, `Barbell Glute Bridge` | Both exist, but buried in `category: "powerlifting"` instead of `strength`. |
| **Meadows Row** / **Landmine Row** | `One-Arm Long Bar Row` (and duplicate `Bent Over One-Arm Long Bar Row`) | Archaic `"Long Bar"` naming; neither `"Meadows"` nor `"Landmine Row"` matches. |
| **Chest-Supported Dumbbell Row** | `Dumbbell Incline Row` | Exists in instructions (*"lean into an incline bench"*), but `"Chest-Supported"` returns 0 matches. |
| **Assault Bike / Air Bike (Cardio)** | `Air Bike` (`body only`, `strength`, `abdominals`) | **Name collision!** `Air Bike` is a floor bicycle crunch, not a fan/assault cardio bike. |
| **Rowing Machine (Erg / Concept2)** | `Rowing, Stationary` (`cardio`, `machine`, `quadriceps`) | Inverted comma name; `primaryMuscles` is `quadriceps` (lats/middle back relegated to secondary). |
| **Stair Climber / StepMill** | `Stairmaster` and `Step Mill` | Duplicate trademarked/near-identical rows. |
| **Box Jump (Standard)** | `Front Box Jump` (`other`, `hamstrings`) & `Box Jump (Multiple Response)` | Both have `equipment: "other"` and `primaryMuscles: ["hamstrings"]`! |
| **Assisted Pull-Up** | `Band Assisted Pull-Up` (`other`, `force: null`) | Only band-assisted exists (missing `force`, `equipment: "other"`); no **Machine Assisted Pull-Up**. |
| **Goblet Squat (Dumbbell)** | `Goblet Squat` (`kettlebells`) | Locked exclusively to `kettlebells`; no dumbbell goblet squat. |
| **Sissy Squat (Bodyweight)** | `Weighted Sissy Squat` (`barbell`, `expert`) | Only weighted barbell variant exists; no standard bodyweight/sissy-squat-bench version. |
| **Pistol Squat (Bodyweight)** | `Kettlebell Pistol Squat`, `Smith Machine Pistol Squat` | No plain bodyweight `Pistol Squat`. |
| **Two-Hand Kettlebell Swing** | `One-Arm Kettlebell Swings` (`0 instructions!`) | Only single-arm exists—and its `instructions` array is **completely empty**. |
| **Side Plank** | `Side Bridge` (`0 instructions!`, `mechanic: null`) | Obscure name, **zero instructions**, missing `mechanic`. |
| **Face Pull** | `Face Pull` (`cable`) | Exists, but has only a **single-sentence instruction**. |
| **Power Clean** | `Power Clean` (`strength`, `hamstrings`) | Buried in `strength` (not `olympic weightlifting`) with a **580-word, 24-step essay**. |

### 3.2 Completely Missing Modern Staples (Programmatically Verified: 0 Exact Matches)

| Discipline | Verified Missing High-Demand Staples (0 Matches in `seedData/exercises.ts`) | Est. Additions |
|---|---|---:|
| **Strength & Hypertrophy** | `Dumbbell Romanian Deadlift`, `Single-Leg Romanian Deadlift` (DB/BB), `Machine Hip Thrust` (Glute Drive), `Pendulum Squat`, `Belt Squat`, `Dumbbell Goblet Squat`, `Dumbbell Walking Lunge`, `Bodyweight Sissy Squat`, `Pendlay Row`, `Seal Row` (Chest-Supported Barbell Row), `Machine Chest-Supported Row`, `Incline Machine Chest Press` (selectorized), `Machine Assisted Pull-Up`, `Machine Assisted Dip`, `Weighted Parallel Bar Dip`, `Weighted Chin-Up`, `Machine Lateral Raise`, `Bayesian Cable Curl`, `Single-Arm Triceps Pushdown`, `Crossbody Cable Triceps Extension`, `Cable Triceps Kickback`, `Half-Kneeling Landmine Press`, `Standing Landmine Press`, `45-Degree Back Extension`, `Tibialis Raise`, `Single-Arm Iliac Lat Pulldown` | ~24–26 |
| **Powerlifting** | `Pause Squat`, `Pause Bench Press`, `Pause Deadlift`, `Tempo Squat`, `Spoto Press`, `Larsen Press`, `Safety Squat Bar Squat`, `Block Pull` | ~6–8 |
| **Bodyweight & Calisthenics** | `Bodyweight Pistol Squat`, `Burpee`, `Toes to Bar`, `Hanging Knee Raise` (pull-up bar), `L-Sit`, `Dragon Flag`, `Pike Push-Up`, `Diamond Push-Up`, `Archer Push-Up`, `Wall Sit`, `Box Jump` (canonical single-rep) | ~10–11 |
| **Kettlebell & Functional** | `Two-Hand Kettlebell Swing`, `Kettlebell Clean and Press`, `Kettlebell Halo`, `Suitcase Carry`, `Overhead (Waiter) Carry`, `Wall Ball`, `Barbell Thruster`, `Dumbbell Thruster` | ~8 |
| **Cardio & Conditioning** | `Assault / Air Bike` (Fan Bike), `SkiErg`, `Indoor Cycling (Spin Bike)`, `Incline Treadmill Walk`, `Outdoor Running`, `Swimming` | ~6 |
| **Core & Mobility** | `Side Plank` (canonical w/ instructions), `Bird Dog`, `Copenhagen Plank`, `Hollow Body Hold`, `Cable Woodchopper (High-to-Low & Low-to-High)`, `90/90 Hip Switch`, `Pigeon Stretch`, `Couch Stretch`, `Thoracic Rotation (Open Book)`, `Shoulder Dislocates (Band/PVC)` | ~10–11 |
| **Total Recommended Net Additions** | | **~60–70** |

---

## 4. Recommendations for Downstream Map `#162` Tickets

1. **Overhaul `equipment` to eliminate `"other"` bloat and the `null` vs. `"body only"` split:**
   - Unify `null` and `"body only"` into a single non-nullable **`Bodyweight`** equipment value (or allow explicit `Bodyweight` + dedicated apparatus values).
   - Split the 122 `"other"` rows into clean, gym-filterable equipment categories (aligned with Hevy/Strong): e.g., `Barbell`, `Dumbbell`, `EZ Curl Bar`, `Trap Bar`, `Kettlebell` (singular!), `Cable`, `Machine`, `Smith Machine` (or keep under `Machine` with naming consistency), `Bodyweight`, `Pull-Up Bar`, `Dip Bars`, `Rings / Suspension`, `Resistance Band`, `Weight Plate`, `Medicine Ball`, `Plyo Box`, `Sled`, `Cardio Machine`, `Specialty / Strongman` (retiring `"other"` as a dumping ground, or restricting it to genuine edge cases like `Ab Wheel` / `Jump Rope` / `Battle Ropes`).
2. **Repair muscle taxonomy & allow multi-primary muscles:**
   - Remove all 9 primary/secondary overlaps and fix the ~35+ verified biomechanical misclassifications (bench presses, deadlifts, box jumps, hip adduction, cardio, Olympic lifts).
   - Consider splitting `Shoulders` (or tagging `Front / Side / Rear Delts` or keeping `Shoulders` + `Upper Back` vs. `Lats` vs. `Lower Back`) and adding `Cardio` / `Full Body` (and optionally `Obliques` / `Hip Flexors`) so cardio and total-body movements stop distorting `Quadriceps` volume analytics.
3. **Recalibrate `category`, `force`, `mechanic`, and `level`:**
   - Reassign `Barbell Hip Thrust`, `Barbell Glute Bridge`, `Good Morning`, `Glute Ham Raise`, and `Floor Press` cleanly between `strength` and `powerlifting`; move `Power Clean` to `olympic weightlifting`; move `Superman`, `Stomach Vacuum`, `Scissor Kick`, and `Toe Touchers` out of `stretching` into `strength`; move `Isometric Chest Squeezes` out of `plyometrics`.
   - Backfill the 7 missing `strength` `force` values and 7 missing active `mechanic` values; treat `null` as intentional *only* for cyclic `cardio` and static `stretching` (or add `carry`/`locomotion` if desired).
   - Re-evaluate `level` from scratch using objective technical complexity rules (never rating partner stretches `expert` and depth jumps `beginner`).
4. **Introduce `aliases` (and `legacyKey` / `legacyNames`) in the catalog schema:**
   - Directly satisfies map `#162`'s standing constraint #3 (*Transition & portability safety*): preserves deterministic cutover mapping for renames (`Split Squat with Dumbbells` -> `Dumbbell Bulgarian Split Squat`, `Standing Low-Pulley Deltoid Raise` -> `Standing Cable Lateral Raise`, `Butterfly` -> `Pec Deck Machine Fly`, `Air Bike` -> `Bicycle Crunch`) and duplicate merges (`Hammer Grip Incline DB Bench Press` -> `Neutral-Grip Incline Dumbbell Press`), while making search work seamlessly across colloquial gym synonyms (`RDL`, `BSS`, `OHP`, `GHR`, `Nordic`, `Pec Deck`, `Trap Bar` / `Hex Bar`).
5. **Standardize naming & author concise, original instructions:**
   - Enforce a strict naming grammar: `[Equipment (when disambiguating)] [Modifier] [Canonical Movement]` — consistent hyphenation (`Pull-Up`, `Push-Up`, `Sit-Up`, `Single-Arm`, `Single-Leg`), consistent singular/plural (`Triceps`, `Biceps`, `Fly`), zero slashes, zero inverted commas, zero `-SMR` jargon, zero `DB` abbreviations.
   - Replace scraped Bodybuilding.com essays with crisp, original 3–5 step cues (~45–80 words per exercise) with automated CI validation rejecting empty instructions, empty steps, duplicate instruction blocks, and scrape typos.

---

## Sources & Verification Reproducibility

- **Primary codebase files inspected:**
  - `apps/openfit/db/seedData/exercises.ts` (873 entries, verified programmatically with Bun scripts across every field)
  - `apps/openfit/db/seed.ts` (reference seed lists, image fetch URL, `equipmentId` null handling)
  - `apps/openfit/db/schema/exercises.ts` & `apps/openfit/db/schema/reference.ts` (Drizzle SQLite schema)
- **Upstream primary sources:**
  - `yuhonas/free-exercise-db` (`https://github.com/yuhonas/free-exercise-db`, `README.md`, `schema.json`, Unlicense)
  - `wrkout/exercises.json` (`https://github.com/wrkout/exercises.json`, `README.md`, Public Domain)
- **External fitness & workout-tracker benchmarks:**
  - ExRx.net Exercise Directory Classification (Mechanics: Compound/Isolated; Force: Push/Pull; Utility: Basic/Auxiliary)
  - NSCA *Essentials of Strength Training and Conditioning* (4th ed., Core/Structural/Power vs. Assistance classification & fundamental movement patterns)
  - Hevy built-in exercise library & API docs (`https://api.hevyapp.com/docs/`, 400+ exercises, equipment & muscle group taxonomies)
  - Strong built-in exercise library (`https://www.strong.app/`, 450+ exercises)
  - Boostcamp (`https://www.boostcamp.app/`) & MacroFactor Workouts (`https://macrofactor.com/`)
