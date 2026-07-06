# SU Dashboard Project Rules & Metadata

- **Production URL**: The official production deployment URL for this project is [https://su-dashboard-e7250.web.app/](https://su-dashboard-e7250.web.app/) (Firebase Hosting). Always reference this URL as the primary production URL when discussing or verifying live deployments.
- **Continuous Deployment**: Always push changes to Git (`git push`) and deploy to Firebase (`npx -y firebase-tools deploy`) after completing code modifications or user requests.
- **Database Data Extraction**: Always extract user, profile, and entity information directly from the database (e.g., Firestore / db state arrays) rather than relying solely on local session storage or hardcoded fallbacks, unless explicitly specified otherwise.
