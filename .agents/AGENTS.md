# SU Dashboard Project Rules & Metadata

> **See [`CLAUDE.md`](../CLAUDE.md) first** — it is the primary agent guide (security
> invariants, deploy workflow, gotchas) and restates the rules below. Keep the two in
> sync; prefer editing `CLAUDE.md`.

- **Production URL**: The official production deployment URL for this project is [https://su-dashboard-e7250.web.app/](https://su-dashboard-e7250.web.app/) (Firebase Hosting). Always reference this URL as the primary production URL when discussing or verifying live deployments.
- **Continuous Deployment**: Always push changes to Git (`git push`) and deploy to Firebase (`npx -y firebase-tools deploy`) after completing code modifications or user requests.
- **Database Data Extraction**: Always extract user, profile, entity information, and dropdown choices (e.g., branch, city, department) directly from existing information in the database (e.g., Firestore / db state arrays like `members`, `departments`, `settings`) rather than relying on hardcoded default lists or local session fallbacks, unless explicitly specified otherwise.
