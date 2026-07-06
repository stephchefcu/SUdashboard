/**
 * One-time backfill: populate the public `directory` collection from existing
 * members immediately (the syncDirectory scheduled Cloud Function otherwise
 * refreshes it every 30 minutes). Run once after deploying:
 *
 *   node scripts/backfillDirectory.js
 */

import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'fs';

const keyPath = './serviceAccountKey.json';
if (!fs.existsSync(keyPath)) {
  console.error('Error: ./serviceAccountKey.json not found in project root. Run from the project root.');
  process.exit(1);
}

const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function backfill() {
  console.log('--- Backfilling directory from members ---');
  const membersSnap = await db.collection('members').get();
  if (membersSnap.empty) {
    console.log('No members found. Nothing to backfill.');
    return;
  }

  let batch = db.batch();
  let count = 0;
  membersSnap.forEach((docSnap) => {
    const m = docSnap.data() || {};
    batch.set(db.collection('directory').doc(docSnap.id), {
      id: docSnap.id,
      name: m.name || '',
      role: m.role || 'Member',
      department: m.department || 'General',
    });
    count += 1;
  });

  await batch.commit();
  console.log(`Backfilled ${count} directory entries.`);
}

backfill()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Backfill failed:', err);
    process.exit(1);
  });
