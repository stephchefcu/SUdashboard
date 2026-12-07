// `npm run dev:emu`: the app on your machine against the Firebase emulators,
// with the browser tests' seed data — the replacement for the old offline mode.
// Runs inside `firebase emulators:exec` (see package.json), so the emulators
// stop when this does (Ctrl-C). Nothing here can reach production: the project
// is the demo- one and the functions get dummy secrets (e2e/emulator-env.mjs).
import { spawn } from 'node:child_process';
import { resetEmulators, seedStandard, PASSWORD } from '../e2e/helpers.js';

await resetEmulators();
await seedStandard();
console.log(`
  SU Dashboard on the emulators — http://localhost:5173
  Sign in with any of these (password: ${PASSWORD}):
    boss@x.com   admin and owner (Aziza Karimova)
    b@x.com      member, Head of Events (Bek Tursunov)
    c@x.com      member (Cia Rahimova)
  Data resets on every start. Telegram and email calls just fail in the log.
`);

const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    // Same demo config as playwright.config.js: overrides any real .env values.
    VITE_USE_EMULATORS: '1',
    VITE_FIREBASE_API_KEY: 'demo-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'demo-su-e2e.firebaseapp.com',
    VITE_FIREBASE_PROJECT_ID: 'demo-su-e2e',
    VITE_FIREBASE_APP_ID: '1:1:web:1',
    VITE_FIREBASE_STORAGE_BUCKET: '',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '',
    VITE_SENTRY_DSN: '',
    VITE_RECAPTCHA_SITE_KEY: '',
  },
});
const stop = () => vite.kill('SIGTERM');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
vite.on('exit', (code) => process.exit(code ?? 0));
