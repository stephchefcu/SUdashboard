import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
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
})
