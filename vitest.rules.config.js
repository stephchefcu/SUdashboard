import { defineConfig } from 'vitest/config';

// Config for the Firestore security-rules suite (test/*.rules.test.js). Kept
// separate from the default suite because these tests require the Firestore
// emulator; they're launched by `npm run test:rules`, which wraps this in
// `firebase emulators:exec`. Run serially — they share one emulator project and
// clear Firestore between tests.
export default defineConfig({
  test: {
    include: ['test/**/*.{test,spec}.{js,mjs}'],
    environment: 'node',
    testTimeout: 20000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
});
