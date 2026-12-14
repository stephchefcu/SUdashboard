/**
 * End-to-end test of the Firebase Auth flow against the live backend, using the
 * client SDK (same paths the app uses):
 *   register -> members read denied (pending) -> admin approves -> access granted.
 *
 *   TEST_ADMIN_EMAIL=… TEST_ADMIN_PASSWORD=… node scripts/testAuthFlow.js
 *   (an admin account to approve with — never hard-code one here)
 *
 * Clean-up: delete the test account it created from the Firebase console
 * (Authentication → Users) and remove its member/application docs. There is
 * deliberately no bulk reset script — the old resetAuthData.js deleted EVERY
 * Auth user with no confirmation, which is far too blunt a tool to keep around.
 */
import { initializeApp } from 'firebase/app';
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, collection, getDocs } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import fs from 'fs';

const env = Object.fromEntries(
  fs.readFileSync('.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  }),
);

const adminEmail = process.env.TEST_ADMIN_EMAIL;
const adminPassword = process.env.TEST_ADMIN_PASSWORD;
if (!adminEmail || !adminPassword) {
  console.error('Set TEST_ADMIN_EMAIL and TEST_ADMIN_PASSWORD (an admin account to approve with).');
  process.exit(1);
}

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});
const auth = getAuth(app);
const db = getFirestore(app);
const functions = getFunctions(app);

const testEmail = `test_${Date.now()}@example.com`;
const testPw = 'Test123!';
const results = {};

async function main() {
  // 1. Register (createUser + write own pending application)
  const cred = await createUserWithEmailAndPassword(auth, testEmail, testPw);
  const uid = cred.user.uid;
  await setDoc(doc(db, 'applications', uid), {
    id: uid, uid, email: testEmail, emailLowerCase: testEmail,
    name: 'Test User', username: `testuser_${Date.now()}`,
    department: 'Events', role: 'Member', status: 'pending', isAdmin: false,
    date: new Date().toISOString().split('T')[0],
  });
  results['1_registered_and_wrote_application'] = true;

  // 2. Pending user must NOT be able to read members, and has no approved claim
  try {
    await getDocs(collection(db, 'members'));
    results['2_members_read_before_approval'] = 'ALLOWED (BAD)';
  } catch {
    results['2_members_read_before_approval'] = 'DENIED (good)';
  }
  const trBefore = await cred.user.getIdTokenResult(true);
  results['3_approved_claim_before'] = trBefore.claims.approved === true;
  await signOut(auth);

  // 3. Admin approves via the Cloud Function
  await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
  await httpsCallable(functions, 'approveMember')({
    uid,
    memberData: { name: 'Test User', email: testEmail, username: 'testuser', department: 'Events', role: 'Officer' },
  });
  results['4_admin_approveMember_call'] = 'SUCCESS';
  await signOut(auth);

  // 4. Approved user can now log in and read members
  const cred2 = await signInWithEmailAndPassword(auth, testEmail, testPw);
  const trAfter = await cred2.user.getIdTokenResult(true);
  results['5_approved_claim_after'] = trAfter.claims.approved === true;
  try {
    const snap = await getDocs(collection(db, 'members'));
    results['6_members_read_after_approval'] = `ALLOWED (${snap.size} docs) (good)`;
  } catch (e) {
    results['6_members_read_after_approval'] = `DENIED (BAD): ${e.code}`;
  }
  const md = await getDoc(doc(db, 'members', uid));
  results['7_member_doc_created'] = md.exists();
  await signOut(auth);

  console.log(JSON.stringify(results, null, 2));
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('TEST ERROR:', err);
  console.log(JSON.stringify(results, null, 2));
  process.exit(1);
});
