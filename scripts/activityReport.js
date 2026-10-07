/**
 * READ-ONLY member activity report: who actually uses the dashboard, who never
 * came back after signing up, and who has Telegram linked. Writes nothing.
 *
 *   node scripts/activityReport.js
 *
 * Uses serviceAccountKey.json like the other admin scripts (Admin SDK — it can
 * read everything, so keep the output to yourself; it prints names and
 * departments, no emails or phone numbers). Against the emulators instead, set
 * FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST (+ GCLOUD_PROJECT).
 *
 * "Last active" is Auth's lastRefreshTime — when the member last had the app
 * open — not the console's "Signed in" column, which is only the last time
 * they typed their password (see scripts/lib/activity.mjs).
 */
import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'fs';
import { summarizeActivity } from './lib/activity.mjs';

if (process.env.FIRESTORE_EMULATOR_HOST) {
  initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-su' });
} else {
  initializeApp({ credential: cert(JSON.parse(fs.readFileSync('./serviceAccountKey.json', 'utf8'))) });
}

async function run() {
  const users = [];
  let pageToken;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    page.users.forEach((u) => users.push({
      uid: u.uid,
      creationTime: u.metadata.creationTime,
      lastSignInTime: u.metadata.lastSignInTime,
      lastRefreshTime: u.metadata.lastRefreshTime,
      disabled: u.disabled,
      claims: u.customClaims || {},
    }));
    pageToken = page.pageToken;
  } while (pageToken);

  const snap = await getFirestore().collection('members').get();
  const members = new Map(snap.docs.map((d) => [d.id, d.data()]));
  const { rows, totals } = summarizeActivity(users, members);

  const pct = (n) => (totals.members ? `${Math.round((n / totals.members) * 100)}%` : '–');
  console.log(`\nApproved, active-account members: ${totals.members}`);
  console.log(`  used the app in the last 7 days : ${totals.active7} (${pct(totals.active7)})`);
  console.log(`  used the app in the last 30 days: ${totals.active30} (${pct(totals.active30)})`);
  console.log(`  never came back after sign-up   : ${totals.neverReturned} (${pct(totals.neverReturned)})`);
  console.log(`  Telegram linked                 : ${totals.telegramLinked} (${pct(totals.telegramLinked)})\n`);

  console.table(rows.map((r) => ({
    name: r.name,
    department: r.department,
    'last active': new Date(r.lastActive).toISOString().slice(0, 10),
    'days ago': r.daysSinceActive,
    'never returned': r.neverReturned ? 'yes' : '',
    telegram: r.telegram ? 'linked' : '—',
  })));
}

run().then(() => process.exit(0)).catch((err) => {
  console.error('activityReport failed:', err.message || err);
  process.exit(1);
});
