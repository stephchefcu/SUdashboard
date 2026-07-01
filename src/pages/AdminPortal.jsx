import { useState, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Dashboard from './Dashboard';
import Team from './Team';
import Projects from './Projects';
import Events from './Events';
import Announcements from './Announcements';
import Applications from './Applications';
import Suggestions from './Suggestions';
import MemberProfile from './MemberProfile';
import { useData } from '../context/DataContext';

export default function AdminPortal() {
  const { admins = [], saveAdmin, members = [], saveMember } = useData();
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return window.sessionStorage.getItem('su-admin-auth') === 'true';
  });

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  // Ensure suadmin exists in Firestore admins collection on mount
  useEffect(() => {
    if (admins && !admins.some((a) => a.username === 'suadmin')) {
      saveAdmin({
        id: 'admin-suadmin',
        username: 'suadmin',
        password: 'suadmin123',
        name: 'SU Administrator',
        email: 'admin@studentunion.edu',
        role: 'Administrator'
      });
    }
  }, [admins, saveAdmin]);

  // Ensure Behruz Botirov exists in members collection as Administrator on mount
  useEffect(() => {
    if (members && !members.some((m) => m.name === 'Behruz Botirov')) {
      saveMember({
        id: 'member-behruz',
        name: 'Behruz Botirov',
        role: 'Administrator',
        department: 'Executive',
        email: 'behruz.botirov@university.ac.uk',
        phone: '+44 7700 100300',
        bio: 'Lead System Administrator for the Student Union Team, managing core IT infrastructures and database workflows.',
        skills: ['Database Management', 'Security Protocols', 'React', 'Firebase'],
        avatar: '',
        joinDate: '2025-09-01',
        year: '3rd Year',
        faculty: 'Computer Science',
        socialLinks: {
          linkedin: 'https://linkedin.com/in/behruz-botirov',
          instagram: 'https://instagram.com/behruz.admin'
        },
        level: 0,
        reportsTo: null,
        username: 'behruz',
        password: '123',
        isAdmin: true,
        birthDate: '2004-05-15',
        telegram: '@behruz_botirov',
        city: 'Tashkent',
        branch: 'Main Campus',
        currentSchool: 'Academic Lyceum of WIUT',
        dreamUniversity: 'Westminster International University in Tashkent',
        major: 'Business Information Systems',
        interests: 'Coding, Cybersecurity, Databases, Table Tennis'
      });
    }
  }, [members, saveMember]);

  const handleLogin = (e) => {
    e.preventDefault();
    const masterAdmin = username.trim().toLowerCase() === 'suadmin' && password === 'suadmin123';
    const dbAdmin = admins.some(
      (a) => a && a.username && a.username.toLowerCase() === username.trim().toLowerCase() && a.password === password
    );
    const memberAdmin = members.some(
      (m) => m && m.username && m.username.toLowerCase() === username.trim().toLowerCase() && m.password === password && m.isAdmin === true
    );

    if (masterAdmin || dbAdmin || memberAdmin) {
      window.sessionStorage.setItem('su-admin-auth', 'true');
      window.sessionStorage.setItem('su-admin-user', username.trim().toLowerCase());
      setIsAuthenticated(true);
      setAuthError(false);
    } else {
      setAuthError(true);
    }
  };

  const handleLogout = () => {
    window.sessionStorage.removeItem('su-admin-auth');
    window.sessionStorage.removeItem('su-admin-user');
    setIsAuthenticated(false);
  };

  if (!isAuthenticated) {
    return (
      <div className="admin-login-wrapper">
        <div className="admin-login-card glass-panel">
          <div style={{ textAlign: 'center', marginBottom: '28px' }}>
            <div className="admin-login-logo">
              <img src="/logo.png" alt="Logo" />
            </div>
            <h2 className="admin-login-title">Admin Sign In</h2>
            <p className="admin-login-subtitle">Student Union Team Control Center</p>
          </div>

          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Username</label>
              <input
                type="text"
                placeholder="Enter admin username"
                value={username}
                onChange={(e) => { setUsername(e.target.value); setAuthError(false); }}
                style={{ margin: 0 }}
                className={`form-input ${authError ? 'input-error' : ''}`}
                autoFocus
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Password</label>
              <input
                type="password"
                placeholder="Enter admin password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setAuthError(false); }}
                style={{ margin: 0 }}
                className={`form-input ${authError ? 'input-error' : ''}`}
              />
            </div>

            {authError && (
              <p style={{ fontSize: '0.78rem', color: 'var(--color-urgent)', margin: 0, fontWeight: 500, textAlign: 'center', animation: 'shake 0.3s' }}>
                Invalid username or password. Please try again.
              </p>
            )}

            <button
              type="submit"
              className="btn-primary admin-login-btn"
              style={{ width: '100%', padding: '12px', background: 'var(--accent-start)', color: '#ffffff', fontWeight: 600, fontSize: '0.9rem', border: 'none', cursor: 'pointer', marginTop: '6px', borderRadius: '8px' }}
            >
              Sign In
            </button>
          </form>

          <div style={{ marginTop: '28px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)', textAlign: 'center' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500 }}>Authorized Staff Access Only</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-layout">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} onSignOut={handleLogout} />
      <main className={`main-content ${collapsed ? 'sidebar-is-collapsed' : ''}`}>
        
        {/* Clean Header Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '16px', marginBottom: '24px', borderBottom: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
            Student Union Admin Console
          </div>
        </div>

        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="profile" element={<MemberProfile />} />
          <Route path="team" element={<Team />} />
          <Route path="team/:memberId" element={<MemberProfile />} />
          <Route path="projects" element={<Projects />} />
          <Route path="events" element={<Events />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="applications" element={<Applications />} />
          <Route path="suggestions" element={<Suggestions />} />
          <Route path="*" element={<Navigate to="" replace />} />
        </Routes>
      </main>
    </div>
  );
}
