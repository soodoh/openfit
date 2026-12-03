---
"openfit": minor
---

Add user custom exercises, JSON/CSV data export & import, and PWA / self-hosted readiness.

- Allow authenticated users to create, edit, and delete their own custom exercises (`0004_add_exercise_created_by`) with strict per-user visibility and ownership isolation.
- Add `GET /api/export` and `POST /api/import` supporting OpenFit JSON backups and Strong/Hevy-compatible CSV workout logs (with CSV formula-injection escaping), accessible from a new **Data** tab in Profile Settings.
- Add `manifest.webmanifest` and PWA meta tags and remove external Google Fonts CDN links for offline and privacy-friendly self-hosting.
