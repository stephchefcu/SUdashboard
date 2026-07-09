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
              if (id.includes('firebase')) return 'firebase';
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
