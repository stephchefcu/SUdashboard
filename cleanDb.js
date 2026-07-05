/**
 * Database & Auth Cleaning Script
 * Completely deletes all documents across all Firestore collections and all Firebase Authentication users.
 * 
 * Prerequisites:
 * 1. Install firebase-admin: npm install firebase-admin
 * 2. Download your Firebase Service Account JSON key from the Firebase Console
 *    (Project Settings > Service Accounts > Generate New Private Key) and save it as serviceAccountKey.json in the current working directory.
 * 
 * Run with: node cleanDb.js
 */

const admin = require('firebase-admin');
const fs = require('fs');

if (!fs.existsSync('./serviceAccountKey.json')) {
  console.error('Error: ./serviceAccountKey.json not found. Please place your serviceAccountKey.json in this directory.');
  process.exit(1);
}

const serviceAccount = require('./serviceAccountKey.json');

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const auth = admin.auth();
const db = admin.firestore();

async function cleanFirestore() {
  console.log('--- Starting Firestore Cleanup ---');
  const colNames = [
    'members',
    'projects',
    'events',
    'announcements',
    'departments',
    'eventTypes',
    'applications',
    'suggestions',
    'meetings'
  ];

  for (const colName of colNames) {
    const snapshot = await db.collection(colName).get();
    console.log(`Checking collection: ${colName} (${snapshot.size} documents found)`);
    
    for (const doc of snapshot.docs) {
      if (colName === 'projects') {
        const tasksSnap = await db.collection('projects').doc(doc.id).collection('tasks').get();
        for (const taskDoc of tasksSnap.docs) {
          await taskDoc.ref.delete();
        }
        if (tasksSnap.size > 0) {
          console.log(`  Deleted ${tasksSnap.size} tasks for project ${doc.id}`);
        }
      }
      await doc.ref.delete();
    }
    if (snapshot.size > 0) {
      console.log(`Deleted all documents in ${colName}.`);
    }
  }
  console.log('--- Firestore Cleanup Complete ---\n');
}

async function cleanAuth() {
  console.log('--- Starting Firebase Authentication Cleanup ---');
  let totalDeleted = 0;
  let nextPageToken;

  do {
    const listUsersResult = await auth.listUsers(100, nextPageToken);
    const uids = listUsersResult.users.map(user => user.uid);
    if (uids.length > 0) {
      const deleteResult = await auth.deleteUsers(uids);
      totalDeleted += deleteResult.successCount;
      console.log(`Deleted ${deleteResult.successCount} auth users (Failed: ${deleteResult.failureCount})`);
    }
    nextPageToken = listUsersResult.pageToken;
  } while (nextPageToken);

  console.log(`--- Auth Cleanup Complete (Total deleted: ${totalDeleted}) ---\n`);
}

async function run() {
  try {
    await cleanFirestore();
    await cleanAuth();
    console.log('🎉 Database and Authentication cleaned successfully!');
    process.exit(0);
  } catch (err) {
    console.error('Error during database cleanup:', err);
    process.exit(1);
  }
}

run();
