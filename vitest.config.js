import { defineConfig } from 'vitest/config';

// Default test suite = fast, dependency-free unit tests under src/ (plus the pure
// Cloud Functions guards in functions/guards.js). The Firestore
// security-rules tests under test/ need the Firestore emulator (and Java 11+), so
// they're deliberately excluded here and run separately via `npm run test:rules`.
// This keeps `npm test` (and CI) green without spinning up any external service.
export default defineConfig({
  test: {
    include: ['src/**/*.{test,spec}.{js,jsx}', 'functions/*.test.js', 'scripts/lib/*.test.mjs'],
    environment: 'node',
  },
});
