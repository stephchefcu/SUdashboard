/**
 * Enable the Email/Password sign-in provider on this Firebase project via the
 * Identity Toolkit Admin API, using the service account. One-off setup step for
 * the Firebase Auth migration.
 *
 *   node scripts/enableEmailAuth.js
 */
import { initializeApp, cert } from 'firebase-admin/app';
import fs from 'fs';

const key = JSON.parse(fs.readFileSync('./serviceAccountKey.json', 'utf8'));
const app = initializeApp({ credential: cert(key) });
const projectId = key.project_id;

const { access_token: token } = await app.options.credential.getAccessToken();

const url = `https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config?updateMask=signIn.email.enabled,signIn.email.passwordRequired`;
const res = await fetch(url, {
  method: 'PATCH',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ signIn: { email: { enabled: true, passwordRequired: true } } }),
});

const text = await res.text();
console.log('HTTP', res.status);
console.log(text);
process.exit(res.ok ? 0 : 1);
