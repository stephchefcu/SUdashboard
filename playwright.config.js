// Browser tests: the real app (Vite dev server) against the Firebase emulators
// (Auth, Firestore with the real rules, Functions) on a throwaway demo- project.
// Run with `npm run test:e2e` — it starts the emulators and then this.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  // One browser at a time against one emulator: each file resets and seeds
  // the data it needs, so files must not overlap.
  workers: 1,
  fullyParallel: false,
  // A failure is a finding, not something to retry away.
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5174',
    viewport: { width: 1280, height: 900 },
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: 'npx vite --port 5174 --strictPort',
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Demo config only: these override any real VITE_ values (CI's workflow env,
    // a local .env) so the app can only ever reach the emulators.
    env: {
      VITE_USE_EMULATORS: '1',
      VITE_FIREBASE_API_KEY: 'demo-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-su-e2e.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-su-e2e',
      VITE_FIREBASE_APP_ID: '1:1:web:1',
      VITE_FIREBASE_STORAGE_BUCKET: 'demo-su-e2e.appspot.com',
      VITE_FIREBASE_MESSAGING_SENDER_ID: '',
      VITE_SENTRY_DSN: '',
      VITE_RECAPTCHA_SITE_KEY: '',
    },
  },
});
