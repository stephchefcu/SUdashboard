import { doc, getDoc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { app, db, useEmulators } from './config';

/**
 * "Remind me in this browser": a member who hasn't connected Telegram can let
 * the dashboard send a browser notification reminding them to — and nothing
 * else (functions/pushNudge.js; at most three, stops once they connect).
 * The browser's push token goes to pushSubs/{uid} (their own doc, rules-checked).
 * Nothing is kept in localStorage.
 */

const SW_URL = '/firebase-messaging-sw.js';
const MAX_TOKENS = 5;

// Browser tests (emulators) have no FCM: there the flow runs with a fake token,
// and only when the test asks for it. Vite drops this in production builds.
const fakePush = () => useEmulators && typeof window !== 'undefined' && window.__SU_PUSH_TEST__ === true;

/** Can this browser get web pushes at all? */
export async function pushSupported() {
  if (useEmulators) return fakePush();
  if (!app || !db) return false;
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) return false;
  try {
    const { isSupported } = await import('firebase/messaging');
    return await isSupported();
  } catch {
    return false;
  }
}

/** Is a reminder set up for this member (in any browser)? */
export async function pushReminderOn(uid) {
  if (!db || !uid) return false;
  try { return (await getDoc(doc(db, 'pushSubs', String(uid)))).exists(); } catch { return false; }
}

/** Ask the browser's permission, get a push token, store it. Throws a readable error. */
export async function enablePushReminder(uid) {
  if (!uid) throw new Error('Sign in first.');
  if (fakePush()) {
    await setDoc(doc(db, 'pushSubs', String(uid)), { tokens: ['e2e-token'], updatedAt: serverTimestamp() });
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(permission === 'denied'
      ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.'
      : 'Notifications weren’t allowed.');
  }
  const { getMessaging, getToken } = await import('firebase/messaging');
  const registration = await navigator.serviceWorker.register(SW_URL);
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY || undefined;
  let token;
  try {
    token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
  } catch (err) {
    console.warn('push token failed:', err?.code || err);
    throw new Error('This browser couldn’t sign up for reminders. Connecting Telegram works everywhere.');
  }
  if (!token) throw new Error('This browser couldn’t sign up for reminders.');
  const ref = doc(db, 'pushSubs', String(uid));
  const snap = await getDoc(ref).catch(() => null);
  const old = snap?.exists() ? snap.data().tokens || [] : [];
  const tokens = [token, ...old.filter((t) => t !== token)].slice(0, MAX_TOKENS);
  await setDoc(ref, { tokens, updatedAt: serverTimestamp() });
}

/** Stop the reminders (every browser of this member). */
export async function disablePushReminder(uid) {
  if (!uid) return;
  if (!fakePush()) {
    try {
      const { getMessaging, deleteToken } = await import('firebase/messaging');
      await deleteToken(getMessaging(app));
    } catch { /* this browser had none */ }
  }
  await deleteDoc(doc(db, 'pushSubs', String(uid)));
}
