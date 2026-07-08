/**
 * Stale Field Cleanup Script
 *
 * Removes fields that the app no longer uses from existing Firestore documents:
 *   - projects:  `tags`
 *   - meetings:  `agenda`, `notes`
 *
 * These fields are ignored by the current UI (harmless if left in place); this
 * script physically purges them so documents match the current data model.
 *
 * SAFETY: Runs in DRY-RUN mode by default — it only reports what it *would*
 * delete and writes nothing. Pass --apply (or -y) to actually perform the
 * deletions.
 *
 * Usage:
 *   node cleanupStaleFields.js            # dry run, no writes
 *   node cleanupStaleFields.js --apply    # perform the cleanup
 */

import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import fs from 'fs';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const APPLY = process.argv.includes('--apply') || process.argv.includes('-y');

if (!fs.existsSync('./serviceAccountKey.json')) {
  console.error('Error: ./serviceAccountKey.json not found. Please place your serviceAccountKey.json in this directory.');
  process.exit(1);
}

const serviceAccount = require('./serviceAccountKey.json');

initializeApp({ credential: cert(serviceAccount) });

const db = getFirestore();

// Collection -> list of field names to strip from each document.
const STALE_FIELDS = {
  projects: ['tags'],
  meetings: ['agenda', 'notes'],
};

async function cleanCollection(colName, fields) {
  const snapshot = await db.collection(colName).get();
  console.log(`\nCollection: ${colName} (${snapshot.size} documents)`);

  let affected = 0;
  let batch = db.batch();
  let batchCount = 0;

  for (const doc of snapshot.docs) {
    const data = doc.data();
    const present = fields.filter((f) => Object.prototype.hasOwnProperty.call(data, f));
    if (present.length === 0) continue;

    affected += 1;
    console.log(`  ${doc.id}: stripping [${present.join(', ')}]`);

    if (APPLY) {
      const update = {};
      present.forEach((f) => { update[f] = FieldValue.delete(); });
      batch.update(doc.ref, update);
      batchCount += 1;
      // Firestore batches are capped at 500 writes.
      if (batchCount >= 400) {
        await batch.commit();
        batch = db.batch();
        batchCount = 0;
      }
    }
  }

  if (APPLY && batchCount > 0) {
    await batch.commit();
  }

  console.log(`  -> ${affected} document(s) ${APPLY ? 'updated' : 'would be updated'}.`);
  return affected;
}

async function run() {
  console.log(APPLY
    ? '--- Stale Field Cleanup: APPLYING changes ---'
    : '--- Stale Field Cleanup: DRY RUN (no writes). Pass --apply to commit. ---');

  let total = 0;
  try {
    for (const [colName, fields] of Object.entries(STALE_FIELDS)) {
      total += await cleanCollection(colName, fields);
    }
    console.log(`\n${APPLY ? '🎉 Cleanup complete.' : 'Dry run complete.'} ${total} document(s) affected in total.`);
    process.exit(0);
  } catch (err) {
    console.error('Error during cleanup:', err);
    process.exit(1);
  }
}

run();
