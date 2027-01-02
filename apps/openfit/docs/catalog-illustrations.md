# Making catalog illustrations

How the Exercise catalog's illustrations are drawn, checked, approved and recorded. [Exercise catalog files](exercise-catalog.md#illustrations) covers the files, their sizes and the CI checks.

An illustration is a plain lavender-grey figure with slate equipment, without highlighted muscles. Movements have two images, the start and the end pose. Holds, stretches, steady cardio, sports and classes have one. Training types, such as Tempo Run, use their parent's.

## Files

| File                                | Content                                                                      |
| ----------------------------------- | ---------------------------------------------------------------------------- |
| `illustrations/poses.json`          | What each picture shows: camera, equipment, start and end pose               |
| `illustrations/style-reference.png` | The picture every start image takes its style from                           |
| `illustrations/records.json`        | For each illustration: the date, the prompt version per image, the approval  |
| `scripts/illustrations/prompt.ts`   | The prompt. Raise `PROMPT_VERSION` with any change to its wording            |
| `scripts/illustrate.ts`             | Commands to print a prompt, make room for or shift a pose, and finish images |

Prompt versions 1–4 were used in the pilot, before the prompt was committed; version 6 was used between versions 5 and 7 without a commit of its own. Versions 6 and 7 differ only for exercises with a cable, so many records without one say 6 where 7 was used. [ASSETS-LICENSE.md](../../../ASSETS-LICENSE.md) states the tool and the licence for the whole set.

## Steps

1. **Describe the pose** in `poses.json`. The image model takes words literally, so give visible facts: where each hand and foot is, which joints are straight, what carries the body. Choose a camera that shows both arms.
2. **Draw the start image** from the style reference, with `bun scripts/illustrate.ts prompt <catalogKey> 1`. Use Antigravity (`agy`) on a personal Google sign-in, never an API key: unset `GEMINI_API_KEY`, `GOOGLE_API_KEY` and `GOOGLE_GEMINI_BASE_URL`, because `agy` uses that account when one is set. Don't copy sign-in tokens from another tool, which Antigravity's terms forbid.
3. **Review it**, and only then **draw the end image** as an edit of the accepted start image. Where the end pose is taller, `poses.json` has a `startScale`: shrink the start image with `make-room` first, and use the shrunk one from then on. Where only a planted foot moved sideways, slide the end image back with `shift`.

   These work better than drawing a difficult pose from nothing, and need a hand-written prompt:
   - **Borrow:** when a related exercise has an approved picture with the right body position, edit that one and change only the equipment. Try this first.
   - **End first:** draw the harder pose from the style reference, and make the other one an edit of it.
   - **Continue:** when an end pose stops halfway, edit the halfway picture again instead of the start.
4. **Finish** both with `bun scripts/illustrate.ts finish <catalogKey> <start> <end>`, and look closely at any image it reports. It also checks the size limits that CI enforces.
5. **Show the maintainer** a contact sheet of about 40 exercises, without the reviewer's verdicts. Post the approval on [#551](https://github.com/soodoh/openfit/issues/551), and link it in `records.json` and the pull request.

Each image gets three attempts, each from a clean source: a failed start is drawn again from the style reference, and a failed end is edited again from the accepted start, unless one of the ways in step 3 gives a better source. After three, the exercise goes on a "needs a person" list and keeps the placeholder.

Commit only approved images, and replace them one at a time, because every version stays in the Git history. Until the app switches to this catalog, title the pull requests `chore(catalog): …` and add no changeset. After that, use `feat` or `fix` with one.

## Reviewer checklist

The reviewer is a model that did not draw the image. It describes what it sees before it decides, and rejects an image for any of these:

- **Pose:** wrong for the exercise, or anatomically broken. Count arms, legs and hands, check that limbs keep their length between the two images, and check what carries the body. The start and the end must clearly differ. The movement must be recognisable from the two images alone: have the reviewer name it before telling it which exercise they show. An arm that should point to the side must not seem to reach in front of or past the head, and arms that open together must open evenly.
- **Equipment:** wrong, malformed, disconnected, or passing through the body. Trace every rope, cable, band and strap from end to end and count its strands. A stub on the wrong side of a fist reads as an extra rope.
- **Colour:** any violet on the figure.
- **Background:** a floor, a shadow or text.
- **Cut off:** the figure or equipment leaves the picture.
- **Style:** a dark outline around the figure, gradients, or another kind of figure.
- **Alignment:** the camera, the figure's size or fixed equipment jumps between the two images. Compare the two side by side, also when both were borrowed from other exercises: each can be fine alone and still not match.

If the maintainer rejects something the reviewer passed, extend this list before the next sheet.

## Limits

The account allowed about 100 images per 5 hours in the pilot, and an exercise took about 2 images, with retries. "No capacity" errors (503) are temporary: wait a minute and repeat the call, which doesn't count as an attempt. A 429 says when the limit resets.
