---
"openfit": patch
---

Add SQLite indexes on exercise visibility, name, and child foreign-key columns (`exercises.created_by_user_id`, `exercises.name`, and `exercise_id` across exercise images, muscles, and instructions) to avoid full table scans during exercise queries and cascade deletes.
