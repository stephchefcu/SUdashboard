import { Routes, Route, Navigate } from 'react-router-dom';
import AdminPortal from './pages/AdminPortal';
import LandingPage from './pages/LandingPage';
import Register from './pages/Register';

function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/register" element={<Register />} />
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
