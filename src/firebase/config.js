import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { initializeFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { getStorage, connectStorageEmulator } from 'firebase/storage';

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

// Browser tests (npm run test:e2e) run the app against the local Firebase
// emulators and a `demo-` project. Only that run sets VITE_USE_EMULATORS; in a
// normal build it's undefined, so this branch (and the emulator imports) are
// compiled away and production can never point at an emulator.
const useEmulators = import.meta.env.VITE_USE_EMULATORS === '1';

let app;
let db = null;
let auth = null;
let functions = null;
// Cloud Storage holds chat photos. Null when the build has no bucket: the chat
// then keeps sending photos inline, as before (src/firebase/chatPhotos.js).
let storage = null;

if (isFirebaseConfigured) {
  try {
    app = initializeApp(firebaseConfig);

    // App Check (bot/abuse protection) — enabled only if a reCAPTCHA v3 site
    // key is configured. Safe to run before enforcement is turned on: it just
    // starts attaching App Check tokens to requests.
    const appCheckKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
    if (appCheckKey && !useEmulators) {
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
    if (firebaseConfig.storageBucket) {
      storage = getStorage(app);
      // The SDK retries a failing upload for up to 10 minutes; give up sooner
      // and send the photo inline instead (src/firebase/chatPhotos.js).
      storage.maxUploadRetryTime = 10000;
      storage.maxOperationRetryTime = 10000;
    }

    if (useEmulators) {
      connectFirestoreEmulator(db, '127.0.0.1', 8080);
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFunctionsEmulator(functions, '127.0.0.1', 5001);
      if (storage) connectStorageEmulator(storage, '127.0.0.1', 9199);
    }
  } catch (err) {
    console.error('Firebase initialization error:', err);
  }
}

export { app, db, auth, functions, storage, useEmulators };
