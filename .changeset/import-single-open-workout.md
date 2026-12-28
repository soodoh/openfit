---
"openfit": patch
---

Data import now keeps at most one workout in progress. When no workout is already in progress, only the imported session without a valid end time that started latest stays unfinished (the first one on a tie). Any other open session—and all of them when a workout is already in progress—is imported as finished at its start time, leaving the existing workout unchanged and keeping all sessions and sets.
