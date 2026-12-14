/**
 * Bootstrap Admin Script
 * 
 * Sets the `{ admin: true }` custom claim on a target user account via Admin SDK,
 * bypassing the requirement that `promoteToAdmin` must be called by an existing admin.
 * Also sets `isAdmin: true` on their Firestore member document for UI consistency.
 * 
 * Usage:
 *   cd functions
 *   node ../scripts/bootstrap_admin.js <email-or-uid>
 * 
 * The target is required — there is no default account.
 */

let admin;
try {
  admin = require('../functions/node_modules/firebase-admin');
} catch {
  try {
    admin = require('firebase-admin');
  } catch {
    console.error('Please run this script after installing dependencies: cd functions && npm install');
    process.exit(1);
  }
}

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const targetInput = (process.argv[2] || '').trim();
if (!targetInput) {
  console.error('Usage: node ../scripts/bootstrap_admin.js <email-or-uid>');
  process.exit(1);
}

async function bootstrapAdmin() {
  console.log(`Searching for target user: "${targetInput}"...`);

  let uid = null;
  let email = null;
  let memberRef = null;

  // Check if targetInput is a UID directly
  const docByUid = await db.collection('members').doc(targetInput).get();
  if (docByUid.exists) {
    uid = docByUid.id;
    email = docByUid.data().email;
    memberRef = docByUid.ref;
  } else {
    // Check by email
    const emailLower = targetInput.toLowerCase();
    let snap = await db.collection('members').where('emailLowerCase', '==', emailLower).limit(1).get();
    if (snap.empty) {
      snap = await db.collection('members').where('email', '==', targetInput).limit(1).get();
    }
    if (snap.empty) {
      snap = await db.collection('members').where('username', '==', targetInput).limit(1).get();
    }
    if (snap.empty) {
      // Scan fallback
      const all = await db.collection('members').get();
      for (const d of all.docs) {
        const m = d.data();
        if ((m.email && m.email.toLowerCase() === emailLower) || (m.username && m.username.toLowerCase() === emailLower)) {
          uid = d.id;
          email = m.email;
          memberRef = d.ref;
          break;
        }
      }
    } else {
      uid = snap.docs[0].id;
      email = snap.docs[0].data().email;
      memberRef = snap.docs[0].ref;
    }
  }

  if (!uid) {
    console.error(`\n[ERROR] Could not find any member matching "${targetInput}".`);
    console.error(`Please make sure the user has registered first via the app registration form or migration script.\n`);
    process.exit(1);
  }

  console.log(`Found member: UID=${uid}, Email=${email}`);
  console.log(`Setting custom claim { admin: true } via Firebase Auth Admin SDK...`);

  await admin.auth().setCustomUserClaims(uid, { admin: true });

  console.log(`Updating Firestore member doc isAdmin=true for UI consistency...`);
  if (memberRef) {
    await memberRef.update({ isAdmin: true, role: 'Executive Admin' }).catch(() => {});
  }

  console.log(`\n======================================================`);
  console.log(`SUCCESS! User "${email}" (${uid}) is now an Executive Admin.`);
  console.log(`They will have full admin privileges upon their next token refresh / login.`);
  console.log(`======================================================\n`);
}

bootstrapAdmin().catch((err) => {
  console.error('Bootstrap admin failed:', err);
  process.exit(1);
});
