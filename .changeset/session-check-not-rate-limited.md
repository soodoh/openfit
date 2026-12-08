---
"openfit": patch
---

Signed-in users no longer see the guest landing, as if signed out, when the server is busy. Session checks are no longer rate limited: with no trusted client IP, every visitor shared one limit, so enough page loads in a row from anyone made the server refuse them for up to 10 seconds.
