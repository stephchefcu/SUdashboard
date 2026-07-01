import { Routes, Route, Navigate } from 'react-router-dom';
import AdminPortal from './pages/AdminPortal';
import MembersPage from './pages/MembersPage';
import LandingPage from './pages/LandingPage';

function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/admin/*" element={<AdminPortal />} />
      <Route path="/members" element={<MembersPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
