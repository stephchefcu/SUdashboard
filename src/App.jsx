import { Suspense } from 'react';
import { lazyPage } from './utils/chunkReload';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useSession } from './context/DataContext';
import { isFirebaseConfigured } from './firebase/config';
import LandingPage from './pages/LandingPage';

// Keep the landing/login page eager (it's the common entry point). The heavy
// registration form and the whole authenticated app shell load on demand so
// they stay out of the initial bundle.
const AdminPortal = lazyPage(() => import('./pages/AdminPortal'));
const Register = lazyPage(() => import('./pages/Register'));
const TelegramEntry = lazyPage(() => import('./pages/TelegramEntry'));
// Secret Santa — temporary, its own link only (src/santa/, functions/santa.js).
const SantaPage = lazyPage(() => import('./santa/SantaPage'));
// Public: Google's consent screen links here.
const Privacy = lazyPage(() => import('./pages/Privacy'));
// Google sends a member back here after "Connect Google Calendar".
const GoogleCalendarReturn = lazyPage(() => import('./pages/GoogleCalendarReturn'));

const RouteFallback = () => (
  <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600 }}>
    Loading…
  </div>
);

// A build without Firebase config has nothing to talk to (there is no offline
// mode any more): say how to get a working copy instead of a dead sign-in page.
function NotConfigured() {
  return (
    <main style={{ maxWidth: '560px', margin: '12vh auto', padding: '0 24px', lineHeight: 1.6 }}>
      <h1 className="page-title">SU Dashboard isn't configured</h1>
      <p>This copy was built without Firebase settings, so it can't load any data.</p>
      <p>For a local copy with test data, run <code>npm run dev:emu</code> (needs Java 21). To use a real Firebase project, copy <code>.env.example</code> to <code>.env</code> and fill it in.</p>
    </main>
  );
}

function App() {
  const { currentUser } = useSession();
  if (!isFirebaseConfigured) return <NotConfigured />;

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={currentUser ? <Navigate to="/app" replace /> : <LandingPage />} />
        <Route path="/register" element={currentUser ? <Navigate to="/app" replace /> : <Register />} />
        <Route path="/tg" element={<TelegramEntry />} />
        <Route path="/santa" element={<SantaPage />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/calendar/google" element={<GoogleCalendarReturn />} />
        <Route path="/app/*" element={<AdminPortal />} />
        <Route path="/admin/*" element={<Navigate to="/app" replace />} />
        <Route path="/admin" element={<Navigate to="/app" replace />} />
        <Route path="/members/*" element={<Navigate to="/app" replace />} />
        <Route path="/members" element={<Navigate to="/app" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
