import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { initializeFirestore } from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import { getFunctions } from 'firebase/functions';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured =
  !!firebaseConfig.apiKey && firebaseConfig.apiKey !== 'YOUR_API_KEY';

let app;
let db = null;
let auth = null;
let functions = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);

    // App Check (bot/abuse protection) — enabled only if a reCAPTCHA v3 site
    // key is configured. Safe to run before enforcement is turned on: it just
    // starts attaching App Check tokens to requests.
    const appCheckKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
    if (appCheckKey) {
      try {
        initializeAppCheck(app, {
          provider: new ReCaptchaV3Provider(appCheckKey),
          isTokenAutoRefreshEnabled: true,
        });
      } catch (err) {
        console.warn('App Check initialization failed:', err);
      }
    }

    // Auto-detect long-polling: some networks/proxies/corporate firewalls block
    // Firestore's default WebChannel streaming transport, which surfaces as
    // "Could not reach Cloud Firestore backend" and a stuck, data-less app even
    // though plain HTTPS works. This lets the SDK fall back to long-polling on
    // those clients while still using the faster WebChannel where it works.
    db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
    auth = getAuth(app);
    functions = getFunctions(app);
  } catch (err) {
    console.error('Firebase initialization error:', err);
  }
}

export { db, auth, functions };
