import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { DataProvider } from './context/DataContext.jsx'
import { NotificationProvider } from './context/NotificationContext.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { reloadForNewVersion } from './utils/chunkReload.js'

// A tab still on the previous version asks for files the last deploy removed:
// reload once into the new version instead of failing (src/utils/chunkReload.js).
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault()
})

// Error monitoring — active only when a Sentry DSN is configured. Loaded lazily
// so the ~Sentry SDK stays out of the initial critical bundle.
//
// This app holds member PII (email, phone, birthDate, telegram), so the privacy
// posture is stated explicitly rather than left to SDK defaults — a default can
// change under us on a version bump, and "we relied on it being false" is not
// something you want to discover from an incident. Do NOT add
// Sentry.replayIntegration here: session replay records the DOM, which on this
// app means recording member PII straight out of the Team pages.
const sentryDsn = import.meta.env.VITE_SENTRY_DSN
if (sentryDsn) {
  import('@sentry/react').then((Sentry) => {
    Sentry.init({
      dsn: sentryDsn,
      environment: import.meta.env.MODE,
      tracesSampleRate: 0.1,
      // Never attach IP addresses, cookies or user identity to events.
      sendDefaultPii: false,
    })
  }).catch(() => {})
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <NotificationProvider>
          <DataProvider>
            <App />
          </DataProvider>
        </NotificationProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
)
