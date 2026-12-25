---
"openfit": patch
---

Reconcile set, set group, and session deletions when a delete fails after potentially committing (such as a lost response or 404), removing already-deleted items from the cache and still offering Undo for deleted sets.
