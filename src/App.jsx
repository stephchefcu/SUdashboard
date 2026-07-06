import { Routes, Route, Navigate } from 'react-router-dom';
import { useData } from './context/DataContext';
import AdminPortal from './pages/AdminPortal';
import LandingPage from './pages/LandingPage';
import Register from './pages/Register';

function App() {
  const { currentUser } = useData();

  return (
    <Routes>
      <Route path="/" element={currentUser ? <Navigate to="/app" replace /> : <LandingPage />} />
      <Route path="/register" element={currentUser ? <Navigate to="/app" replace /> : <Register />} />
      <Route path="/app/*" element={<AdminPortal />} />
      <Route path="/admin/*" element={<Navigate to="/app" replace />} />
      <Route path="/admin" element={<Navigate to="/app" replace />} />
      <Route path="/members/*" element={<Navigate to="/app" replace />} />
      <Route path="/members" element={<Navigate to="/app" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
