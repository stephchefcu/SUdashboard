import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getFirestore } from 'firebase/firestore';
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

    db = getFirestore(app);
    auth = getAuth(app);
    functions = getFunctions(app);
  } catch (err) {
    console.error('Firebase initialization error:', err);
  }
}

export { db, auth, functions };
