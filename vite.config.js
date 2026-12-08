import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // Firebase web config is baked in at build time. If it's missing we'd ship a
  // bundle where login shows "Firebase is not configured" — so fail the build
  // loudly instead. Checks both a local `.env` (loadEnv) and CI's process.env.
  const fileEnv = loadEnv(mode, process.cwd(), '')
  const apiKey = process.env.VITE_FIREBASE_API_KEY || fileEnv.VITE_FIREBASE_API_KEY
  if (command === 'build' && !apiKey) {
    throw new Error(
      '\n\n[build blocked] VITE_FIREBASE_API_KEY is not set.\n' +
      'Create a .env from .env.example (public Firebase web config) before building,\n' +
      'or run via CI which injects it. Values live in .github/workflows/ci.yml.\n'
    )
  }

  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              // Split the Firebase SDK by product instead of one ~590KB chunk, so
              // the sub-bundles download in parallel and cache independently (a
              // change in one product doesn't bust the others). Firestore is by
              // far the largest, so isolating it is the biggest win. Order matters:
              // check the specific products before the generic firebase/app core.
              if (id.includes('firebase') || id.includes('@firebase')) {
                if (id.includes('firestore')) return 'firebase-firestore';
                if (id.includes('/auth') || id.includes('@firebase/auth')) return 'firebase-auth';
                if (id.includes('functions')) return 'firebase-functions';
                if (id.includes('app-check')) return 'firebase-appcheck';
                if (id.includes('@firebase/storage')) return 'firebase-storage';
                if (id.includes('@firebase/messaging')) return 'firebase-messaging';
                return 'firebase-core';
              }
              if (id.includes('react-icons')) return 'icons';
              // Keep Sentry in its own chunk so, being imported only dynamically,
              // it loads lazily instead of riding along in the eager vendor chunk.
              if (id.includes('@sentry')) return 'sentry';
              return 'vendor';
            }
          }
        }
      }
    }
  }
})
