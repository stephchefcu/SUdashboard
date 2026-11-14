import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useData } from './context/DataContext';
import LandingPage from './pages/LandingPage';

// Keep the landing/login page eager (it's the common entry point). The heavy
// registration form and the whole authenticated app shell load on demand so
// they stay out of the initial bundle.
const AdminPortal = lazy(() => import('./pages/AdminPortal'));
const Register = lazy(() => import('./pages/Register'));
const TelegramEntry = lazy(() => import('./pages/TelegramEntry'));

const RouteFallback = () => (
  <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600 }}>
    Loading…
  </div>
);

function App() {
  const { currentUser } = useData();

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={currentUser ? <Navigate to="/app" replace /> : <LandingPage />} />
        <Route path="/register" element={currentUser ? <Navigate to="/app" replace /> : <Register />} />
        <Route path="/tg" element={<TelegramEntry />} />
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
