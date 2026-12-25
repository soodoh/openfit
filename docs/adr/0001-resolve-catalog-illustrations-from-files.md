# Resolve built-in illustrations from shipped files, not database rows

A **built-in exercise**'s illustrations ship with the app as static files, and the server finds them from the exercise's `catalogKey` and a generated manifest. `exercise_images` holds only images an administrator uploaded, and a built-in exercise with no rows shows its **Exercise catalog** illustration. This way new artwork reaches every instance on upgrade without syncing image rows, and an administrator's images are never confused with the catalog's.

This was decided while planning the new Exercise catalog, before the code was written; see [the full design](https://github.com/soodoh/openfit/issues/168#issuecomment-8062618984).

## Considered Options

- **Store catalog illustrations as rows with a source column.** Rejected because every upgrade would have to repair rows, and saving the admin form replaces all of an exercise's image rows, so renaming an exercise would look like customising its images.
- **Let administrators mix catalog slides with their own.** Rejected because it needs saved references to individual catalog slides, which break when an upgrade changes how many there are.

## Consequences

- Uploads replace the whole illustration set. Deleting them brings the catalog illustration back, so a built-in exercise cannot be set to show no image.
- An empty `exercise_images` result does not mean an exercise has no image. Code that reads images must fall back to the catalog, and must never write catalog addresses to the table.
- Illustrations of exercises retired from the catalog stay in the repository, because an **archived exercise** still shows them.
