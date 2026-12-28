# openfit

## 0.12.59

### Patch Changes

- 05628eb: Data import now keeps at most one workout in progress. When no workout is already in progress, only the imported session without a valid end time that started latest stays unfinished (the first one on a tie). Any other open session—and all of them when a workout is already in progress—is imported as finished at its start time, leaving the existing workout unchanged and keeping all sessions and sets.

## 0.12.58

### Patch Changes

- c5e9545: Saving a shared exercise in Admin now sends only what you changed, so renaming it no longer rewrites its images, and fields you left alone are not overwritten. Saving without changes just closes the form.

## 0.12.57

### Patch Changes

- c6c634c: Editing a workout in Logs no longer saves a two-digit year as 19xx. Saving a start or end date in such a year now says the year is wrong.

## 0.12.56

### Patch Changes

- bb79d95: Edit a session by the same rules everywhere. The Logs workout detail can now clear a saved rating, and saving there no longer undoes changes made elsewhere while the form was open. On the workout page, times you didn't edit no longer block other changes. A session always needs a name, and the form says so.

## 0.12.55

### Patch Changes

- 8ed34a2: The History tab now charts progress from an assisted exercise to its unassisted version. Assisted, plain and weighted sets share one scale, with a line for each exercise, and both exercises show the same chart. It covers every finished session. For administrators: the chart appears for a pair of built-in exercises only when the unassisted exercise has the Bodyweight load type and the assisted one is linked to it.

## 0.12.54

### Patch Changes

- d4a716c: Keep the RPE button clear of Delete set in routine day rows on touch tablets.

## 0.12.53

### Patch Changes

- 804e07f: Keep the reps unit clear of the weight column in routine day rows beside the day list, by wrapping the row where its controls do not fit on one line.

## 0.12.52

### Patch Changes

- ce1c9b1: A click right after a dialog closes now reaches the page instead of being swallowed by the fading backdrop.

## 0.12.51

### Patch Changes

- 08a1d6c: An assisted exercise can now be linked to its unassisted version. Set the link when you create or edit a custom exercise, or, as an administrator, a shared one. The History tab of each exercise then leads to the other. JSON export and import keep the links of custom exercises.

## 0.12.50

### Patch Changes

- e78644b: The date and time picker's calendar now opens on the selected date's month instead of the current month.
- 95834cb: Repetition units such as "Repetitions" and "Kilometers" no longer run under the weight input in the set rows of routine days and finished workouts on phones. Reps and weight now stack there, which makes those rows taller.

## 0.12.49

### Patch Changes

- 58d4611: Edit Workout now saves changes to a finished workout that started and ended within the same minute, and no longer rounds a start or end time you didn't edit down to the minute.

## 0.12.48

### Patch Changes

- 8c5e5fa: The Finish dialog now asks for your body weight when a workout with bodyweight or assisted sets has none. The volume includes it as you type, and finishing also saves it to your profile if that has none.

## 0.12.47

### Patch Changes

- f70bf2d: New Session now asks for a start date and time when it has been cleared, instead of using the current time, which could save a session that ends before it starts.

## 0.12.46

### Patch Changes

- 514cf7d: In the date and time picker, Shift+Tab from the minute or AM/PM now goes back to the previous part of the time instead of jumping to the calendar.

## 0.12.45

### Patch Changes

- e3673a8: Volume now counts body weight. A set of a Bodyweight exercise adds your body weight plus any added weight, and a set of an Assisted exercise adds your body weight minus the assistance. The Finish dialog and the dashboard use the body weight saved on each workout, so changing the one in your profile leaves finished workouts alone, and editing a workout's own updates its volume. A workout without a body weight counts only added weight. Personal records stay the same.

## 0.12.44

### Patch Changes

- ea20c19: The "Body Weight" unit no longer runs under the buttons beside it in the set rows of routine days and finished workouts on narrow screens.
- 198b806: Edit Session now asks for a start date and time when it has been cleared, instead of closing and keeping the old one.

## 0.12.43

### Patch Changes

- 9f305dd: Clearing part of the time in the date and time picker no longer crashes it. The last complete time is kept.

## 0.12.42

### Patch Changes

- df51c54: Say why an empty file can't be imported, instead of "Invalid request body".

## 0.12.41

### Patch Changes

- 5ad2c77: Clearing a workout's rating in the Edit Session form now removes it. Clearing a finished workout's end time now asks for one instead of closing as if it had saved.
- d78133c: Sets and weight inputs now say what the weight means. Sets of a bodyweight exercise read as `+25 lb × 8` and sets of an assisted exercise as `60 lb assist × 8`, or as plain reps with no weight. Their inputs are labelled "Added weight" and "Assistance".

## 0.12.40

### Patch Changes

- 2198a00: Export and import body weights. JSON and CSV exports include each session's body weight, and import restores it. JSON exports also include the profile's body weight, which import doesn't restore.

## 0.12.39

### Patch Changes

- 3e3f369: The Edit Session form keeps what you typed when the workout is refreshed while the form is open. Fields you haven't changed show the latest saved values.

## 0.12.38

### Patch Changes

- 52c9b6a: Exercises such as pull-ups and dips can have the new Bodyweight load type. Log only the weight you add, and plain and weighted sets share one exercise with two personal records: heaviest added weight and most reps, so plain sets can now set a record. Past sets are ranked by the new records once an exercise's load type changes.

  New instances start with it on the built-in exercises below. Exercises an instance already has keep their load type, so administrators should change these to Bodyweight on the Admin page: Chin-Up, Dips - Chest Version, Dips - Triceps Version, Gironda Sternum Chins, Gorilla Chin/Crunch, Kipping Muscle Up, Mixed Grip Chin, Muscle Up, One Arm Chin-Up, Parallel Bar Dip, Pullups, Ring Dips, Rocky Pull-Ups/Pulldowns, Side To Side Chins, V-Bar Pullup, Weighted Pull Ups and Wide-Grip Rear Pull-Up.

## 0.12.37

### Patch Changes

- 0b2909c: Import files up to 50 MB (was 5 MB), so a long training history can be restored from its own export. JSON exports are no longer indented, which about halves their size.

## 0.12.36

### Patch Changes

- d82a5b5: Each workout keeps its own body weight, copied from your profile when it starts. Change or clear it when you create a session or edit one, and see it in the workout details. Saving a new body weight in your profile also fills the workout in progress if it has none; finished workouts never change.

## 0.12.35

### Patch Changes

- ed6a412: The plate calculator now starts from the current first-set weight and weight unit each time you open it, instead of the values from when it first appeared.

## 0.12.34

### Patch Changes

- 544102d: Save an optional body weight, in lb or kg, in your profile settings.

## 0.12.33

### Patch Changes

- f8d2574: JSON exports keep the load type of shared exercises, so importing into an instance that lacks one no longer creates an assisted exercise as external.
- b540da7: Replacing an exercise with one whose weight means something else, such as swapping assistance for a lifted load, now resets the weight to 0 on sets you haven't logged, including a weight typed but not yet logged. Logged sets keep their weight.

## 0.12.32

### Patch Changes

- dd47c9f: Profile settings say the profile is unavailable, with a Retry, instead of loading forever when there is no profile to show.

## 0.12.31

### Patch Changes

- bb92bac: Keep keyboard focus on **Try again** when a retry of a failed session check fails again on the home and admin pages.

## 0.12.30

### Patch Changes

- b8174e8: Say when the session check fails on Exercises and in the exercise dialog, and offer a retry, instead of silently showing the guest view.

## 0.12.29

### Patch Changes

- 7818483: Say that exercises could not be loaded, with a retry, when a search in the exercise picker fails, instead of "No exercises found".

## 0.12.28

### Patch Changes

- 648ae74: Show Logs, Exercises, the exercise picker, gyms, equipment, exercise history and the admin lists as loading, not empty, when you open them offline.

## 0.12.27

### Patch Changes

- 0bb177e: Stop the Routines page calling the number of routines loaded so far the total, or the number found. While more can load, it now says how many are shown.

## 0.12.26

### Patch Changes

- b1126a2: Stop the Logs page showing "0 workouts" before the workouts have loaded. Calendar and List now show counts only once they are known.

## 0.12.25

### Patch Changes

- 1a3f861: Stop Routines and Exercises from requesting a failed next page over and over while the end of the list is in view. The rows already listed stay, and an error with a retry shows at the end of the list.

## 0.12.24

### Patch Changes

- 896920a: Reject starting or reopening a workout while another is already in progress, so an out-of-date tab or device can no longer leave you with two active workouts.

## 0.12.23

### Patch Changes

- e7f5e91: Say that workouts could not be loaded, and offer a retry, on the Logs page's Calendar and List views instead of showing zero workouts.
- fc0a54b: Say that the session could not be checked, with a retry, instead of showing a signed-in user the guest landing page when the check fails.

## 0.12.22

### Patch Changes

- cfc6c15: Keep Retry and its error reachable in the workout page, workout details, routine days, profile settings and the admin exercise form: a second failure shows right away instead of staying behind a loading message, and keyboard focus stays on Retry until everything has loaded.

## 0.12.21

### Patch Changes

- cc7076b: Wait for the check for a workout in progress to succeed before a workout can be started from Routines or New Session, so a slow or offline check can no longer lead to a second active workout.

## 0.12.20

### Patch Changes

- 2e55b26: The exercise list no longer labels every exercise "Bodyweight" while equipment names are loading or when they fail to load. The equipment name is left out instead. Replace exercise also no longer shows "Showing exercises that target:" with no muscle named.
- 7a11516: Keep the Routines page in its loading state while a first load or a new search waits for a network connection, instead of saying there are no routines.
- 4292ff2: Say that a workout no longer exists, instead of loading forever, when the workout detail dialog opens or refreshes a workout that was deleted elsewhere.

## 0.12.19

### Patch Changes

- 29f1e32: Keep the dashboard's sections in their loading state while a first load waits for a network connection, instead of saying there are no workouts or progress data, or that the training summary failed to load.

## 0.12.18

### Patch Changes

- 4662d88: When the categories, equipment or muscles for a custom exercise fail to load, the form now says which and offers a retry, instead of showing them as empty.
- 3b8b6ea: The "Start from a Routine" picker on the New Session form is now named by its label for screen readers, and clicking the label opens it.

## 0.12.17

### Patch Changes

- 451aae8: Show an error with a Retry button on the New Session form and the Routines page when OpenFit cannot check for a workout in progress, and don't let a second workout start until the check succeeds.
- 09913e9: Show an error with a Retry button in the profile's Settings when the settings cannot be loaded, instead of "Loading settings…" for as long as the dialog is open.
- 85a25ff: Show an error with a Try again button in the workout detail dialog when the workout or units can't be loaded. Choosing a workout on the dashboard or in Logs now opens the dialog even when units failed to load.

## 0.12.16

### Patch Changes

- bd0b85d: Show an error with a Retry button in the routine builder when a workout day's exercises fail to load, instead of a spinner that never stops.
- b59cd45: Show an error with a retry, instead of "No workouts found.", when the workout search in the New Session form fails.

## 0.12.15

### Patch Changes

- 827fdc1: Show an error with a Retry button in exercise details when the exercise fails to load, instead of showing only its name as if it had no details.

## 0.12.14

### Patch Changes

- 3b3f135: The exercises page now shows an error with a retry when the exercise list fails to load, instead of saying the library is empty or that nothing matches.
- 2074bbd: Show an error with a Retry button on the Routines page when routines or a search fail to load, instead of saying there are no routines.
- 585789e: Show an error with a Retry button on the workout page when the workout in progress or the weight and repetition units fail to load. The page no longer says "No Active Workout" when it could not check, or stays on "Loading..." after a failure.

## 0.12.13

### Patch Changes

- 51b58db: Keep the error and Retry button on screen, with keyboard focus, while a failed dashboard section or admin collection is loaded again, such as on returning to the window. Starting a workout stays disabled until the check for a workout in progress has succeeded.

## 0.12.12

### Patch Changes

- 9b2c9ce: Stop Enter from choosing an exercise after Escape has closed the search results in a routine day or the superset dialog.

## 0.12.11

### Patch Changes

- 0001ea0: Keep a failed load's error and Retry button on screen, with keyboard focus, while the app refetches on returning to the window or reconnecting. This covers the exercise search, Exercises page, Replace Exercise dialog, gym equipment selector and profile gym list.

## 0.12.10

### Patch Changes

- 9b80737: Keep keyboard focus in the Add Exercise to Superset dialog: Shift+Tab from the open exercise search now wraps to the dialog's last button instead of moving to the page behind it.

## 0.12.9

### Patch Changes

- bfc1a4e: Choose any exercise search result by keyboard: Arrow Up and Arrow Down move the highlight and Enter chooses the highlighted result.

## 0.12.8

### Patch Changes

- 81a2f13: Fix Profile → Equipment showing an empty area when the gym list fails to load. It now says the gyms could not be loaded and offers a retry.

## 0.12.7

### Patch Changes

- c1b0956: Close the exercise search list when you click another field after choosing a gym or All Equipment.

## 0.12.6

### Patch Changes

- 7d1815d: Fix the "Available equipment" control in the exercise search picker and the Replace exercise dialog reading "All" while a gym's filter applies but the gym list has not loaded. If the gym list fails to load, both now say so and offer a retry, and All Equipment stays selectable.

## 0.12.5

### Patch Changes

- 36f9957: Make the exercise search picker's "Available equipment" menu reachable with the keyboard. Tab now goes from the search field to the menu, then to the retry button when a request has failed, and Shift+Tab goes back the same way. Escape keeps focus in the picker instead of losing it.

## 0.12.4

### Patch Changes

- 86ae094: Fix the exercise search picker and the Replace exercise dialog listing unfiltered exercises before your default gym was known. Both now wait for your profile and offer a retry if it fails to load.

## 0.12.3

### Patch Changes

- 0c1d7cb: Fix the exercise search picker and the Exercises page listing exercises a gym can't support while its equipment was still loading or after it failed to load. Both now wait for the equipment and offer a retry if loading fails.

## 0.12.2

### Patch Changes

- 2fac584: Fix "Replace with similar exercise" listing exercises your gym can't support while its equipment was still loading or after it failed to load. The list now waits for the equipment, offers a retry if loading fails, and clears your selection when the equipment filter changes.

## 0.12.1

### Patch Changes

- 585e6f8: Fix "Replace with similar exercise" listing no exercises. It now names the exercise's primary muscles, lists other exercises that target them, and offers a retry if loading fails.

## 0.12.0

### Minor Changes

- c82d50b: Mark exercises as assisted, so that less assistance is the personal record instead of more. Custom and shared exercises have a load type to set when creating or editing them, and it is part of the JSON export. An assisted exercise has one record, least assistance, and its sets add no volume. Existing exercises keep an external load until you change them; on new instances, Band Assisted Pull-Up starts out as assisted.

## 0.11.25

### Patch Changes

- 5566f84: Reconcile set, set group, and session deletions when a delete fails after potentially committing (such as a lost response or 404), removing already-deleted items from the cache and still offering Undo for deleted sets.

## 0.11.24

### Patch Changes

- 333b947: Allow administrators to clear Equipment, Force, and Mechanic to "None" when editing a shared exercise.

## 0.11.23

### Patch Changes

- 76da6be: Add a Retry action to the "Failed to restore set" notification so a deleted set can be restored after one or more failed Undo attempts, even after the set's row has unmounted.

## 0.11.22

### Patch Changes

- 2f17621: Match imports to an active shared exercise before an active custom exercise with the same name, instead of whichever row SQLite returns first.

## 0.11.21

### Patch Changes

- eaf93c5: Show the full duration of workouts longer than 24 hours. The running workout timer and the finished session page no longer drop whole days: a workout of 26 hours and 5 minutes shows as `26:05:00` and `26h 5m`.

## 0.11.20

### Patch Changes

- 104b3be: Name each set drag handle in an active workout after its set and exercise, so screen readers can tell them apart.

## 0.11.19

### Patch Changes

- 922651f: In a finished session, the drag handles for exercises and sets now have accessible names, so a screen reader says which exercise or set each one moves.
- 1b51944: Starting the set timer with a time that is too long to count down now shows an error instead of "NaN:NaN".

## 0.11.18

### Patch Changes

- 09394f9: In an active workout, a logged set's type and units are now read-only until you unlog it, like its other fields. The message about a rejected reps or time entry now follows the set's unit when you change it.

## 0.11.17

### Patch Changes

- 8ee0c00: At 640px and wider, the rest timer button now keeps space between its label and its borders.
- 0c9bb5a: The container image now installs its runtime dependencies from the lockfile, so it ships the versions OpenFit was tested with, and no longer includes development tools.
- 57d4105: Hide Add Set on a set group with no exercise you can see, where pressing it did nothing.

## 0.11.16

### Patch Changes

- 6d79a59: Reordering exercises or sets in a finished session now tells screen readers the new position, as it already did in active workouts and routine days.
- 828ca46: On phones, the workout screen's Complete and rest timer buttons now keep space between their labels and their borders.

## 0.11.15

### Patch Changes

- 61da39d: The reps input on the active workout screen is now labelled "Reps" instead of "Reps (Repetitions)".

## 0.11.14

### Patch Changes

- 6d7b2dd: A superset with a single exercise now looks and works like any other superset: it has the superset icon, names the exercise on each set and in its last performance, and offers Add round. Replace is still available while all its sets use one exercise.

## 0.11.13

### Patch Changes

- 9d045ae: A typo in the reps or weight of a routine day or finished workout now keeps the previous value. Before, "abc", an empty field or a negative weight was saved as 0, "12x" reps as 12 and a "62,5" weight as 62. Every reps and weight input now takes 0, whole numbers for reps, and a decimal point or comma for weight.

## 0.11.12

### Patch Changes

- ccc4be8: The Finish dialog now counts volume the same way as the dashboard and exercise history: only completed repetition sets with a lb or kg load add to it, warmups included. Timed, distance and Body Weight sets no longer add volume.

## 0.11.11

### Patch Changes

- b70d78e: Sets measured in Minutes now show the set timer in an active workout, like sets measured in Seconds. A 2 minute target counts down from 2:00 and is still saved as 2.

## 0.11.10

### Patch Changes

- 7b112cc: Renaming or deleting a routine now updates the "Start from a Routine" picker too, without reloading.

## 0.11.9

### Patch Changes

- 4c10205: Renaming, rescheduling, adding or deleting a routine day now updates the "Start from a Routine" picker too, without reloading your workout history.

## 0.11.8

### Patch Changes

- 618b089: Starting a workout opens it at once, and renaming or rating a workout in progress no longer reloads the dashboard and exercise history. A set saved late can no longer bring back a workout you just finished or deleted.

## 0.11.7

### Patch Changes

- 2f374dd: Reordering sets or exercises settles on the saved result instead of reloading every session. Reordering in a finished session now updates the dashboard, exercise history and "Previous", and Delete set is unavailable until the new order is saved.

## 0.11.6

### Patch Changes

- 3901e11: Deleting a set, undoing it and deleting an exercise from a workout update the workout from the saved result instead of reloading every session, so the list changes and the Undo notice appears sooner.

## 0.11.5

### Patch Changes

- 52f74c5: Adding sets and exercises, bulk editing, replacing an exercise and saving a set comment update the workout from the saved result instead of reloading every session. Adding an exercise to a finished workout, or changing its set comment, now also refreshes the dashboard, exercise history and "Previous".

## 0.11.4

### Patch Changes

- 3a7dfe0: Logging or editing a set updates the workout from the saved result instead of reloading every session, so logging stays fast on a slow connection. Editing a set in a finished workout still refreshes the dashboard, exercise history and "Previous".

## 0.11.3

### Patch Changes

- 617afa1: A gym and its equipment are saved as a whole. If saving a gym fails, for example because some of its equipment was deleted in the meantime, it keeps its previous name and equipment, and a gym that couldn't be created is no longer left behind half-saved.

## 0.11.2

### Patch Changes

- 217cba4: The Logs Calendar search placeholder now says that search matches workout notes as well as names, as List view does.

## 0.11.1

### Patch Changes

- c764502: The order you give exercises and sets in a workout or routine day is saved as a whole. If saving a new order fails partway, the previous order is kept, and sets or exercises added elsewhere in the meantime stay after the ones you arranged.

## 0.11.0

### Minor Changes

- 30e6dee: Undo after deleting a set now puts it back exactly where it was, with every value and whether it was logged. It also works for an exercise's only set: Undo brings back the exercise in its original place, with its type and comment.

## 0.10.28

### Patch Changes

- 547c1f1: When two quick edits to a routine name, routine description or day name both fail, the field now reverts to the saved text instead of treating the first edit as saved.
- 3448bf2: When a theme picked in the Account menu can't be saved, OpenFit now says so, and the theme you picked stays on screen instead of switching straight back to the saved one.

## 0.10.27

### Patch Changes

- c506416: A failed save of a routine day's schedule now keeps the previous schedule, and a failed routine day creation no longer leaves a day behind.

## 0.10.26

### Patch Changes

- fd66441: Sets that already use another user's custom exercise no longer return its details, and are no longer copied into new sessions or routines or included in data exports.

## 0.10.25

### Patch Changes

- efa8d48: Fix clearing a set group comment: deleting all the text and pressing Update now removes the comment.
- c6459e4: OpenFit no longer repeats a failed save on its own, so a lost response can't save something twice, and a change can't be held while the app is in the background and sent much later. A brief connection problem now shows up as a failed save.

## 0.10.24

### Patch Changes

- 2ffeef9: A set edit that fails in a routine day now always shows an error, even if you've already edited the set again or left the page, and a failed Reps or Weight edit puts the saved value back in the field.
- 55cf69b: Adding sets or replacing an exercise now rejects another user's custom exercise, which previously returned its details.
- 942af2c: When quick changes to a routine day's schedule fail, the weekday buttons now return to the saved days instead of keeping one that was never saved.

## 0.10.23

### Patch Changes

- a53a07d: A failed set type change, set comment save or session delete now shows an error instead of doing nothing, and the set type menu or dialog stays open so you can try again.

## 0.10.22

### Patch Changes

- 25ce7bb: Editing all sets in a group or replacing its exercise can no longer half-apply. If any set fails to save, every set in the group stays as it was.
- 4365766: Show notifications above open dialogs, where their buttons work by pointer and keyboard without closing the dialog.

## 0.10.21

### Patch Changes

- a85f790: Adding an exercise to a superset happens in one step. Either all its sets are added and the group becomes a superset, or nothing changes and you can try again.

## 0.10.20

### Patch Changes

- 875e1e5: Saving while offline now fails instead of waiting for the connection, so "Add Set" and other saves that report errors tell you right away.

## 0.10.19

### Patch Changes

- 53fa6f5: A failed "Add exercise" now shows an error, including inside the routine builder, and keeps your choices, including when you're offline. The button is disabled while the exercise is being added, and the workout refreshes afterwards in case it was saved anyway.
- 5cc9a92: Creating a routine, day, gym, exercise, session or lookup is no longer retried automatically, so a dropped connection can't save it twice. A workout day that fails to save now says so.

## 0.10.18

### Patch Changes

- b94fb0d: In the routine builder on touch screens, a tap made right after flicking an exercise or set into place by its grip is no longer ignored.

## 0.10.17

### Patch Changes

- c733dec: Adding a set or an exercise is no longer retried automatically, so a dropped connection can't save it twice.
- b2f8673: When "Add Set" fails on a single exercise, you now see a "Failed to add set" message. The button is disabled while the set is being added.

## 0.10.16

### Patch Changes

- a333ec3: Importing an OpenFit CSV export keeps text that starts with `=`, `+`, `-` or `@` as you wrote it. A note such as "- felt strong" no longer comes back with an apostrophe in front, and an exercise whose name starts that way is matched instead of added again.
- a333ec3: Imported sets without a known unit use `lb` and `Repetitions` when your profile has no default units, the same as sets you add yourself. Before, they became `Body Weight` and `Kilometers`.

## 0.10.15

### Patch Changes

- 2258fbd: Adding a round to a superset happens in one step. Either every exercise gets its set or none does, and you see a single message saying which.

## 0.10.14

### Patch Changes

- e34d382: Finishing a workout and updating or saving its routine now happen together: if either fails, nothing is saved and the finish dialog stays open to try again. Trying again never creates a second routine. Clearing the rating while finishing now removes it.

## 0.10.13

### Patch Changes

- a309e43: New sets start from your last set of that exercise. Adding a set or an exercise to a workout or routine day copies the reps, weight and units you last used for it anywhere in that workout. If adding an exercise as a new set group fails partway, nothing is added.

## 0.10.12

### Patch Changes

- 41b3b73: Starting a workout from a routine day now copies the whole plan or creates nothing. Before, a failure partway through could leave a half-copied workout.

## 0.10.11

### Patch Changes

- bc51935: A failed data import, or a failed exercise create, update or delete, no longer leaves part of its changes saved. Data left behind by earlier failures is not cleaned up, so check for incomplete or duplicated exercises, routines and sessions if one failed before this upgrade.

## 0.10.10

### Patch Changes

- b4f8a72: Built-in equipment, categories, muscle groups and units an administrator deletes or renames no longer come back under their original names when the server restarts. Deletions and renames made before this upgrade were not recorded: a renamed or deleted entry is created once more on the upgrade restart, so delete it again and it stays deleted.

## 0.10.9

### Patch Changes

- 9a55780: Built-in exercises an administrator deletes or renames no longer come back under their original names when the server restarts. Deletions and renames made before this upgrade were not recorded, so those exercises can reappear once on the upgrade restart; delete them again and they stay deleted.

## 0.10.8

### Patch Changes

- 89a206e: Deleting an exercise no longer deletes logged workouts. An exercise that a workout or routine uses is archived instead: it leaves exercise browsing and pickers (Admin still lists it, marked Archived), while existing sets, routines, history and personal records keep working and still show its name. Unused exercises are still removed.

## 0.10.7

### Patch Changes

- 6de667d: Dashboard personal records and per-session PR counts now come from the shared personal record ledger, matching the exercise history dialog by construction. Each exercise record row displays heaviest weight, estimated 1RM, and best set volume with each metric's own holder date. Weekly and 30-day volume include warmup sets, convert kg and lb into your profile's default weight unit (falling back to lb), and format values to one decimal place.

## 0.10.6

### Patch Changes

- c094cb3: Exercise history personal records count only qualifying sets: warmups, sets with 0 reps or 0 load, Body Weight sets and timed or distance sets no longer set records. kg and lb are compared after converting, and records and volume are shown to one decimal place in your profile's weight unit (lb when none is set). The chart's PR marker and the "Est. 1RM PR" badge follow the session the server credits with the record.
- c31f74a: Fall back to the dumbbell placeholder (or omit failed gallery frames) when an exercise image fails to load across exercise rows, autocomplete, replace modal, detail modal, and the admin exercise form.

## 0.10.5

### Patch Changes

- 5c2694a: Database seeding checks only shared exercises when skipping existing exercise names, so a user's custom exercise no longer prevents seeding a built-in exercise with the same name.
- 1ad7e7f: Unlink orphaned uploaded exercise image files from `uploadsDir` when updating or deleting an exercise through `/api/admin/exercises/$id` removes their last `exercise_images` reference.

## 0.10.4

### Patch Changes

- f41d1aa: Add SQLite indexes on exercise visibility, name, and child foreign-key columns (`exercises.created_by_user_id`, `exercises.name`, and `exercise_id` across exercise images, muscles, and instructions) to avoid full table scans during exercise queries and cascade deletes.

## 0.10.3

### Patch Changes

- 9e57a8f: Exercise history credits the earliest session to reach a personal-record value when sessions tie, matching the dashboard.

## 0.10.2

### Patch Changes

- 248fa67: Exercise history marks the Est. 1RM PR by the session that holds the record, so two sessions that tie on date and estimate no longer both show a PR.

## 0.10.1

### Patch Changes

- 085eb63: Logs search in Calendar view now matches workout notes as well as names, the same as List view.

## 0.10.0

### Minor Changes

- 8aebcd9: Adopt a strict self-hosting contract: secrets from files, `OPENFIT_*` settings, a non-root container with its data at `/data`, health probes, and fail-closed startup. The image is now published for linux/amd64 and linux/arm64 with provenance and an SBOM. See `docs/self-hosting.md` and the reference `deploy/compose.yaml`.

  **Breaking: startup now refuses an invalid configuration.** OpenFit validates every setting before it migrates or serves, prints all problems at once after `[openfit] Startup aborted (fail-closed):`, and exits with status 1. Settings that used to degrade silently now stop startup: a raw secret in the environment, a secret file that is missing, unreadable or too short, a provider with only half its settings (a client ID without its secret, an OIDC provider missing its issuer), a boolean other than `true`/`false`/`1`/`0`, and a data directory the runtime user cannot write. `OPENFIT_ORIGIN` is required in production; `http://` origins remain allowed.

  ### Upgrading
  1. **Change the volume mount from `/app/data` to `/data`** and give the data to the runtime user once (the image now runs as UID/GID 1000, not root):

     ```sh
     docker compose down
     docker run --rm -v <volume>:/data alpine chown -R 1000:1000 /data
     ```

     For a bind mount: `sudo chown -R 1000:1000 <host directory>`. OpenFit never moves or chowns data itself; while the old `/app/data` mount holds a database and `/data` is empty, it refuses to start and prints these commands.

  2. **Move every secret into a file**, readable by UID 1000 (for example a Compose secret under `/run/secrets`), and point the `*_FILE` variable at it. The old variables are refused:

     | Old                                                               | New                                                                                                      |
     | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
     | `BETTER_AUTH_SECRET`                                              | `OPENFIT_BETTER_AUTH_SECRET_FILE` (at least 32 characters)                                               |
     | `ADMIN_PASSWORD`                                                  | `OPENFIT_ADMIN_PASSWORD_FILE`                                                                            |
     | `AUTH_GOOGLE_SECRET`, `AUTH_GITHUB_SECRET`, `AUTH_DISCORD_SECRET` | `OPENFIT_AUTH_GOOGLE_SECRET_FILE`, `OPENFIT_AUTH_GITHUB_SECRET_FILE`, `OPENFIT_AUTH_DISCORD_SECRET_FILE` |
     | `OIDC_<n>_CLIENT_SECRET`                                          | `OPENFIT_OIDC_<n>_CLIENT_SECRET_FILE`                                                                    |

  3. **Rename the other settings.** The old names still work and log a deprecation warning; an old and a new name with different values stop startup.

     | Old                                                                                                     | New                                                                             |
     | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
     | `BETTER_AUTH_BASE_URL` or `VITE_APP_URL`                                                                | `OPENFIT_ORIGIN`                                                                |
     | `DATABASE_URL`                                                                                          | `OPENFIT_DATA_DIR` (the database is `<dir>/openfit.db`; the image sets `/data`) |
     | `ADMIN_USER`                                                                                            | `OPENFIT_ADMIN_USER`                                                            |
     | `DISABLE_REGISTRATION`                                                                                  | `OPENFIT_DISABLE_REGISTRATION`                                                  |
     | `DISABLE_EMAIL_PASSWORD_REGISTRATION`                                                                   | `OPENFIT_DISABLE_EMAIL_PASSWORD_REGISTRATION`                                   |
     | `TRUSTED_PROXIES`                                                                                       | `OPENFIT_TRUSTED_PROXIES`                                                       |
     | `CLIENT_IP_HEADER`                                                                                      | `OPENFIT_CLIENT_IP_HEADER`                                                      |
     | `AUTH_GOOGLE_ID`, `AUTH_GITHUB_ID`, `AUTH_DISCORD_ID`                                                   | `OPENFIT_AUTH_GOOGLE_ID`, `OPENFIT_AUTH_GITHUB_ID`, `OPENFIT_AUTH_DISCORD_ID`   |
     | `OIDC_<n>_PROVIDER_ID`, `_PROVIDER_NAME`, `_CLIENT_ID`, `_ISSUER`, `_SCOPES`, `_ALLOW_ACCOUNT_CREATION` | `OPENFIT_OIDC_<n>_` + the same suffix                                           |
     | `SKIP_EXERCISE_IMAGE_DOWNLOADS`                                                                         | `OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS`                                         |

  4. **Health endpoints:** `GET`/`HEAD` `/health/live` and `/health/ready` (`503` until the database is open and migrated), both `cache-control: no-store`. `/api/health` keeps working as an alias of `/health/ready`. The image's `HEALTHCHECK` polls `/health/ready`.

  Image tags: every main build is tagged `edge`, `main` and `sha-<7>`; `x.y.z`, `x.y`, `x` and `latest` now move only when a release bumps the version.

## 0.9.3

### Patch Changes

- ba5e350: Sign-in rate limits now apply per client instead of to every visitor at once. Before, one person making three wrong guesses every 10 seconds could lock everyone out of signing in, and anyone could make unlimited guesses by sending a new `X-Forwarded-For` value each time. OpenFit now uses the connection address and ignores forwarding headers by default. Behind a reverse proxy or Cloudflare, set the new `TRUSTED_PROXIES` and `CLIENT_IP_HEADER` variables (see the README).

## 0.9.2

### Patch Changes

- 604d4be: Dialog titles and Close stay in view on iPhone when a lower field is revealed. Profile Settings and Data, the gym form and the Logs workout editor could scroll their header out of view. The shared dialog now keeps the header put for these and the other dialogs with their own scroll area, replacing the fix Exercises applied on its own.

## 0.9.1

### Patch Changes

- 1a51763: Signed-in users no longer see the guest landing, as if signed out, when the server is busy. Session checks are no longer rate limited: with no trusted client IP, every visitor shared one limit, so enough page loads in a row from anyone made the server refuse them for up to 10 seconds.

## 0.9.0

### Minor Changes

- 3e7329f: Use larger touch targets, responsive dialogs and sheets, and clearer keyboard focus across OpenFit. Keep unsaved edits on Escape or backdrop taps, show equipment recovery inline, and respect the system’s reduced-motion preference.
- 4c4f199: Log sets in open exercise cards on phones or an aligned ledger on wider screens. Rest starts in the workout dock after a set is saved, and Finish opens a review before the workout moves to Logs.
- 67aa0a3: Reach Dashboard, Routines, Exercises, and Logs from phone tabs or the sticky desktop bar. Resume the same unfinished workout after leaving or reloading, and find appearance settings in Account.
- bb782e8: Scan Admin collections and users in a compact table on wider screens or divided rows on phones. Each row has a named Edit or Edit role action, Delete moves under More actions and asks for confirmation by name, and lookup and role editors keep drafts and show errors inline.
- bb782e8: Sign in and Register use one email-first card under the OpenFit lockup, with named providers below the form. The pages say when sign-in options are still loading or unavailable (with Retry), when email registration is disabled, and when the first account will become the administrator. Errors appear beside the field or action they belong to, and your entries are kept so you can try again.
- bb782e8: Browse exercises as compact rows with a filter rail on wider screens and a counted Filters sheet on phones. Filters can be removed or cleared without losing your search. Signed-in users can jump straight to an exercise's History from its row, and create, edit and delete custom exercises in one form with inline errors and a named delete confirmation.
- bb782e8: Logs shows matching workout counts on each calendar day and lists every workout for the selected day beside or below the month, with an Add workout action even on empty days. Calendar and List open the same workout detail, where one Edit workout form updates the name, start and end, rating and notes without leaving the detail.
- bb782e8: Profile opens on Settings with Settings, Equipment and Data always reachable, and keeps unsaved settings while you browse. Appearance changes apply when you save. Gyms are added, edited and deleted inside Profile from each gym's actions menu, with a named delete confirmation. Data describes what each export contains and what an import adds, and shows each export's or import's progress, result and retry next to it.
- bb782e8: Routines lists each routine's named workout days with their schedules and a Start for each day, so you can start exactly the day you choose; Start explains why it is unavailable while a workout is in progress. Build routine edits one day at a time, with a day rail beside the workspace on wider screens and a day list with an All days return on phones. Routine and day names, the description and weekdays are edited in place, deletions name what they remove, and exercise groups and sets move by dragging their grips or by choosing a position.
- bb782e8: Progress charts show exact values without hover. Weekly volume uses a labeled zero-based scale with a visible zero mark, an outlined current week and a separate peak week, and Weekly values lists each week's volume, sessions and sets. Muscle group balance uses one shared 0–100% scale. Exercise history plots dated estimated 1RMs with gaps for sessions without an estimate, marks the PR only on the session that holds it, and lists every session in Session estimates. The dashboard now shows a retryable error when progress fails to load.
- fedf6be: Give OpenFit a new Tempo Violet palette, locally hosted Plus Jakarta Sans typography, and the Spotter wordmark and install icons. Browser chrome now follows the resolved Light, Dark, or System preference where supported.
- bb782e8: Signed-out visitors to `/` now see a short introduction with Sign in, Browse exercises and a labeled example of logging sets, instead of being sent straight to Sign in. Signed in, the Dashboard leads with today's scheduled workouts, New workout and Browse routines, names the workout in progress and blocks a second start, then shows recent workouts (each opening its workout detail) and your summary before progress charts on phones, with progress beside them on wider screens. Loading and failed sections say so, with Try again, instead of looking empty.

## 0.8.0

### Minor Changes

- 8938757: Add user custom exercises, JSON/CSV data export & import, and PWA / self-hosted readiness.
  - Allow authenticated users to create, edit, and delete their own custom exercises (`0004_add_exercise_created_by`) with strict per-user visibility and ownership isolation.
  - Add `GET /api/export` and `POST /api/import` supporting OpenFit JSON backups and Strong/Hevy-compatible CSV workout logs (with CSV formula-injection escaping), accessible from a new **Data** tab in Profile Settings.
  - Add `manifest.webmanifest` and PWA meta tags and remove external Google Fonts CDN links for offline and privacy-friendly self-hosting.
- 8938757: Add previous performance hints, exercise history charts, progress analytics, and PR badges.
  - Show inline `Prev:` performance hints during active workouts backed by `GET /api/exercises/last-performance`.
  - Add an **Overview / History** tab to `ExerciseDetailModal` (`GET /api/exercises/:id/history`) with personal bests (Max Weight, Est. 1RM, Best Set Volume), progression chart, and recent session logs.
  - Add **Progress & Analytics** cards on the Dashboard (`GET /api/dashboard/analytics`) featuring an 8-week volume bar chart, 30-day muscle group balance, clickable personal records, and PR badges on sessions.
- 8938757: Add workout log list/filter views, today's scheduled workouts, and post-workout summary with routine sync.
  - Add a Calendar/List view toggle, session search and rating filters, and a full day-sessions overflow popover on `/logs`.
  - Surface **Today's Scheduled Workout** cards on the Dashboard based on scheduled routine weekdays with one-click start/resume.
  - Replace the basic end-session prompt with a **Finish Workout Summary** modal showing duration, sets, total volume, star rating, notes, and optional **Update Routine Template** or **Save as New Routine** actions.
- 8938757: Add superset UI support, optional per-set RPE/RIR tracking, and a barbell plate calculator.
  - Add multi-exercise `SUPERSET` set-group UI with superset badges, per-exercise set numbering and `Prev:` hints, an **Add Exercise to Superset** modal, and a multi-exercise **Add Set / Add Round** dropdown.
  - Add optional per-set RPE/RIR tracking (`0003_add_workout_set_rpe`) with a compact inline selector popover and full preservation across template cloning and undo delete.
  - Add a configurable lb/kg **Barbell Plate Calculator** popover with bar weight presets and a visual plate stack breakdown.
- 8938757: Improve active workout mobile ergonomics, rest timer alerts, toast feedback, and navigation polish.
  - Add numeric/decimal mobile keypads, mobile-safe set-row wrapping, inline per-set rest time editing, and a sticky active-workout summary bar with live duration, progress, rest countdown, and Finish button.
  - Persist active rest timer state across navigation/reloads in `sessionStorage` with Web Audio chime, vibration, optional browser notifications, and a mute toggle.
  - Make routine day actions accessible on touch devices and keyboard focus.
  - Add global toast notifications with mutation error surfacing and **Undo** on set deletion.
  - Add active-route styling, a live **Active Workout** pill, and a quick theme switcher to the header, plus a **My Gym** equipment filter on `/exercises`.

### Patch Changes

- 8938757: Fix workout timer icons, profile unit defaults, fractional weights, exercise filtering, and session creation flow.
  - Swap `WorkoutTimer` `-10s` / `+10s` icons to match their actions.
  - Apply user profile default repetition/weight units and inherit previous set values when creating sets and set groups.
  - Support fractional weights via a `real` database column (`0002_workout_set_weight_real`) and decimal parsing.
  - Combine `/exercises` search with active dropdown filters and apply muscle/equipment filtering in SQL before pagination.
  - Navigate to `/workout` when starting a new active session, prevent duplicate active sessions in `EditSessionModal`, and invalidate dashboard queries on session mutations.

## 0.7.0

### Minor Changes

- dcfd093: Support clean graceful shutdown on SIGTERM/SIGINT without external startup wrappers. Avoid scheduling ref'd TanStack Query GC timers during SSR, close the SQLite connection cleanly on process exit, install `tini` as the Docker runtime PID 1 init, fail fast in `docker-entrypoint.sh`, and verify graceful shutdown/restart cycles in CI.

## 0.6.7

### Patch Changes

- 40cfe63: Concentrate registration decisions across signup requests, user creation, and provider status. Honor OIDC provider opt-in consistently, reject unknown creation origins, and keep first-user bootstrap checks fresh. Add login option loading/retry feedback and recover from returned OAuth errors without allowing overlapping attempts.

## 0.6.6

### Patch Changes

- 6995898: Update dependencies and migrate authentication and browser tests for Better Auth 1.7 and Vitest 5. OIDC identity providers must register `/api/auth/callback/<PROVIDER_ID>` as their redirect URI instead of `/api/auth/oauth2/callback/<PROVIDER_ID>`.

## 0.6.5

### Patch Changes

- 6353227: Replace better-sqlite3 with bun:sqlite to eliminate native C++ compilation during Docker builds. Simplifies Dockerfile by using oven/bun:1-alpine as the builder base image and installs production deps directly in the runner stage.

## 0.6.4

### Patch Changes

- ae4515c: Fix deployment base URL issue

## 0.6.3

### Patch Changes

- b093b10: Fix db scripts build for docker

## 0.6.2

### Patch Changes

- a466221: Fix docker build

## 0.6.1

### Patch Changes

- 51fa7f5: Fix docker build

## 0.6.0

### Minor Changes

- c920742: Migrate to tanstack/start + other fixes

## 0.5.1

### Patch Changes

- fd901c3: Reduce docker image size

## 0.5.0

### Minor Changes

- 9c61666: Migrated from Convex to SQLite, React Query, Drizzle, and BetterAuth

## 0.4.1

### Patch Changes

- 0b82e7e: Fix all in one image

## 0.4.0

### Minor Changes

- 69e6020: Add all-in-one Docker image for simplified self-hosting
  - New `docker/all-in-one/` with single-container deployment combining nginx, Convex backend, and Next.js
  - Automatic database initialization on first run
  - Updated GitHub Actions to publish:
    - `ghcr.io/soodoh/openfit:latest` - All-in-one image (recommended)
    - `ghcr.io/soodoh/openfit-standalone:latest` - Next.js only (requires separate Convex)

## 0.3.3

### Patch Changes

- 1c8d9e2: Fix missing NEXT_PUBLIC_CONVEX_URL in Docker builds
  - Set placeholder URL during Docker build so Next.js bakes it into client JS
  - Entrypoint script replaces placeholder with actual runtime value

## 0.3.2

### Patch Changes

- 7d1190e: Fix missing CSS/static assets in Docker image
  - Copy `public/` and `.next/static/` to standalone output directory
  - Required for Next.js standalone mode to serve static assets correctly

## 0.3.1

### Patch Changes

- 69ba8bb: Add semver version tags to Docker publish workflow
  - Docker images now include major and major.minor tags (e.g., `0`, `0.2`)
  - Allows users to pin to rolling version tags for automatic updates within a version range

## 0.3.0

### Minor Changes

- c48176c: Add "End Session" button to active workout page
  - Added a red "End Session" button at the bottom of the current session page
  - Clicking the button sets the session's `endTime` to the current timestamp
  - Automatically navigates back to the workout logs list after ending
  - Uses the existing `sessions.update` mutation for consistency

## 0.2.3

### Patch Changes

- 41f5121: New logo/favicon assets

## 0.2.2

### Patch Changes

- cf03e04: More UI enhancements

## 0.2.1

### Patch Changes

- 491ae14: Upgrade tailwind

## 0.2.0

### Minor Changes

- 7b8ab8d: UI enhancements, almost feature complete

### Patch Changes

- fd3cbf7: Test workflow after checkout update
