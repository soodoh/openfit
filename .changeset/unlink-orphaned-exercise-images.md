---
"openfit": patch
---

Unlink orphaned uploaded exercise image files from `uploadsDir` when updating or deleting an exercise through `/api/admin/exercises/$id` removes their last `exercise_images` reference.
