# Keep administrator edits by comparing with the last synced catalog values

Every start syncs the whole **Exercise catalog** into the database, and administrators may edit a **Built-in exercise**. For each one, OpenFit stores the catalog values it last synced. A part that still matches them follows the catalog; a part that differs is an administrator's edit, and the sync leaves it alone. This way one edit doesn't cut an exercise off from later fixes to its other parts.

Some fields only make sense together, so each of these groups counts as one part: primary and secondary muscles; category, force and mechanic; load type and the link to the unassisted version. Name, equipment, level and instructions are separate parts.

This was decided while planning the new Exercise catalog, before the code was written; see [the full design](https://github.com/soodoh/openfit/issues/169#issuecomment-8134227294).

## Considered Options

- **Mark a field as edited when an administrator saves it.** Rejected because edits saved by an older OpenFit version after a rollback would carry no mark, and the next upgrade would overwrite them.
- **Freeze the whole exercise after any edit.** Rejected because renaming an exercise would stop it from receiving corrected instructions.
- **Track every field on its own.** Rejected because a merge could produce a combination neither side wrote, such as the same muscle as both primary and secondary.
- **Don't allow edits to built-in exercises.** Rejected because administrators should be able to adapt them.

## Consequences

- When the catalog changes a part an administrator edited, the edit stays and Admin shows that the catalog version changed.
- A built-in exercise is never deleted, only archived, so its edits and the record of who removed it survive.
- `updatedAt` can't show whether an exercise was edited, because every save changes it.
- A new catalog field has no last synced value on existing rows. Treat that as not edited, or the field never gets filled in.
