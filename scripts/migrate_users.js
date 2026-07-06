/**
 * One-time Admin Migration Script (Option A)
 * 
 * This script iterates over all existing member records in Firestore's `members` collection,
 * checks if a corresponding private `users/{uid}` document exists, and if not:
 * 1. Generates a secure random temporary password.
 * 2. Hashes the password using bcryptjs.
 * 3. Creates the `users/{uid}` record with the password hash.
 * 4. Ensures `emailLowerCase` and `usernameLowerCase` fields are populated on `members/{uid}`.
 * 5. Outputs a JSON and CSV report of email -> temporary password mappings for distribution.
 * 
 * Usage:
 *   cd functions
 *   node ../scripts/migrate_users.js
 */

const fs = require('fs');
const path = require('path');

// Try requiring from functions node_modules or root node_modules
let admin, bcrypt;
try {
  admin = require('../functions/node_modules/firebase-admin');
  bcrypt = require('../functions/node_modules/bcryptjs');
} catch (e) {
  try {
    admin = require('firebase-admin');
    bcrypt = require('bcryptjs');
  } catch (e2) {
    console.error('Please run this script after installing dependencies: cd functions && npm install');
    process.exit(1);
  }
}

// Initialize Firebase Admin (uses GOOGLE_APPLICATION_CREDENTIALS or default ADC/emulator)
if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

function generateRandomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*';
  let pass = 'SU-';
  for (let i = 0; i < 10; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pass;
}

async function migrateUsers() {
  console.log('Starting migration of existing member accounts...');
  const membersSnap = await db.collection('members').get();
  console.log(`Found ${membersSnap.size} total member records.`);

  const report = [];
  let migratedCount = 0;
  let skippedCount = 0;

  for (const docSnap of membersSnap.docs) {
    const memberId = docSnap.id;
    const memberData = docSnap.data();
    const email = (memberData.email || '').trim();
    const username = (memberData.username || '').trim();

    if (!email) {
      console.warn(`[SKIP] Member ${memberId} (${memberData.name}) has no email address.`);
      skippedCount++;
      continue;
    }

    const emailLower = email.toLowerCase();
    const usernameLower = username.toLowerCase();

    // Check if user doc already exists
    const userDocRef = db.collection('users').doc(memberId);
    const userDoc = await userDocRef.get();

    if (userDoc.exists && userDoc.data().passwordHash) {
      console.log(`[SKIP] User account already exists for ${email} (${memberId}).`);
      skippedCount++;
      continue;
    }

    // Generate and hash temporary password
    const tempPassword = generateRandomPassword();
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(tempPassword, salt);

    // Create private user record
    await userDocRef.set({
      email: emailLower,
      username: usernameLower,
      passwordHash: passwordHash,
      migratedAt: admin.firestore.FieldValue.serverTimestamp(),
      requiresPasswordChange: true
    });

    // Ensure lowercase fields exist on member doc for fast login lookup
    const updates = {};
    if (memberData.emailLowerCase !== emailLower) updates.emailLowerCase = emailLower;
    if (memberData.usernameLowerCase !== usernameLower) updates.usernameLowerCase = usernameLower;
    if (Object.keys(updates).length > 0) {
      await db.collection('members').doc(memberId).update(updates).catch(() => {});
    }

    migratedCount++;
    report.push({
      id: memberId,
      name: memberData.name || 'Unknown',
      email: email,
      username: username || emailLower.split('@')[0],
      tempPassword: tempPassword
    });

    console.log(`[MIGRATED] ${memberData.name} (${email}) -> user doc created.`);
  }

  // Save report to disk
  const outputPathJson = path.join(__dirname, 'migration_report.json');
  const outputPathCsv = path.join(__dirname, 'migration_report.csv');

  fs.writeFileSync(outputPathJson, JSON.stringify(report, null, 2), 'utf8');

  const csvHeader = 'ID,Name,Email,Username,TemporaryPassword\n';
  const csvRows = report.map(r => `"${r.id}","${r.name}","${r.email}","${r.username}","${r.tempPassword}"`).join('\n');
  fs.writeFileSync(outputPathCsv, csvHeader + csvRows, 'utf8');

  console.log('\n========================================');
  console.log(`Migration Complete!`);
  console.log(`Migrated: ${migratedCount} accounts`);
  console.log(`Skipped:  ${skippedCount} accounts`);
  console.log(`Reports saved to:`);
  console.log(` - ${outputPathJson}`);
  console.log(` - ${outputPathCsv}`);
  console.log('========================================\n');
}

migrateUsers().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
