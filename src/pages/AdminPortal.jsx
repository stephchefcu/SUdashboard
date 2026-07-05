import { useState, useEffect, useMemo } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { LuBell } from 'react-icons/lu';
import Sidebar from '../components/Sidebar';
import Dashboard from './Dashboard';
import Team from './Team';
import Projects from './Projects';
import Events from './Events';
import Announcements from './Announcements';
import Applications from './Applications';
import Suggestions from './Suggestions';
import MemberProfile from './MemberProfile';
import Meetings from './Meetings';
import ProjectDetail from './ProjectDetail';
import { useData } from '../context/DataContext';

export default function AdminPortal() {
  const { applications = [], suggestions = [], currentUser, authLoading, login, register, logout, seedDatabase, cleanDatabase } = useData();

  // Notification States
  const [showNotifications, setShowNotifications] = useState(false);
  const [readIds, setReadIds] = useState([]);

  const derivedNotifications = useMemo(() => {
    const list = [];
    
    // Unresolved applications
    (applications || []).filter(a => a.status === 'pending').forEach(a => {
      list.push({
        id: `app-${a.id}`,
        title: 'Pending Registration',
        message: `${a.name} applied for ${a.department}.`,
        read: readIds.includes(`app-${a.id}`),
        time: 'Pending'
      });
    });

    // Unresolved suggestions
    (suggestions || []).forEach(s => {
      list.push({
        id: `sug-${s.id}`,
        title: `Feedback: ${s.topic}`,
        message: `${s.name}: "${s.message.substring(0, 45)}${s.message.length > 45 ? '...' : ''}"`,
        read: readIds.includes(`sug-${s.id}`),
        time: 'Feedback'
      });
    });

    // Default status alert
    list.push({
      id: 'alert-db',
      title: 'Database Synced',
      message: 'Connection to Firestore cloud is active.',
      read: readIds.includes('alert-db'),
      time: 'System'
    });

    return list;
  }, [applications, suggestions, readIds]);

  const unreadCount = useMemo(() => derivedNotifications.filter(n => !n.read).length, [derivedNotifications]);

  const markAsRead = (id) => {
    if (!readIds.includes(id)) {
      setReadIds(prev => [...prev, id]);
    }
  };

  // Close notifications on click outside
  useEffect(() => {
    if (!showNotifications) return;
    const handleOutsideClick = (e) => {
      if (!e.target.closest('#notification-wrapper')) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [showNotifications]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const handleAuth = async (e) => {
    e.preventDefault();
    try {
      setAuthError(false);
      if (isSignUp) {
        await register(username.trim(), password, name.trim());
      } else {
        await login(username.trim(), password);
      }
    } catch (err) {
      console.error('Auth error:', err);
      setAuthError(true);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  if (authLoading) {
    return (
      <div className="admin-login-wrapper">
        <div style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Loading Session...</div>
      </div>
    );
  }


  if (!currentUser) {
    return (
      <div className="admin-login-wrapper">
        <div className="admin-login-card glass-panel">
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div className="admin-login-logo">
              <img src="/logo.png" alt="Logo" />
            </div>
            <h2 className="admin-login-title">{isSignUp ? 'Member Registration' : 'Workspace Sign In'}</h2>
            <p className="admin-login-subtitle">Student Union Team Control Center</p>
          </div>

          <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {isSignUp && (
              <div className="form-group" style={{ margin: 0 }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Full Name</label>
                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(e) => { setName(e.target.value); setAuthError(false); }}
                  style={{ margin: 0 }}
                  className={`form-input ${authError ? 'input-error' : ''}`}
                  required={isSignUp}
                />
              </div>
            )}

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Email</label>
              <input
                type="email"
                placeholder="Enter email address"
                value={username}
                onChange={(e) => { setUsername(e.target.value); setAuthError(false); }}
                style={{ margin: 0 }}
                className={`form-input ${authError ? 'input-error' : ''}`}
                autoFocus
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Password</label>
              <input
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setAuthError(false); }}
                style={{ margin: 0 }}
                className={`form-input ${authError ? 'input-error' : ''}`}
                required
              />
            </div>

            {authError && (
              <p style={{ fontSize: '0.78rem', color: 'var(--color-urgent)', margin: 0, fontWeight: 500, textAlign: 'center', animation: 'shake 0.3s' }}>
                {isSignUp ? 'Registration failed. Email might be in use or password too weak.' : 'Invalid email or password. Please try again.'}
              </p>
            )}

            <button
              type="submit"
              className="btn-primary admin-login-btn"
              style={{ width: '100%', padding: '12px', background: 'var(--accent-start)', color: '#ffffff', fontWeight: 600, fontSize: '0.9rem', border: 'none', cursor: 'pointer', marginTop: '4px', borderRadius: '8px' }}
            >
              {isSignUp ? 'Sign Up as Member' : 'Sign In'}
            </button>
          </form>

          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)', textAlign: 'center' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
              <button
                type="button"
                onClick={() => { setIsSignUp(!isSignUp); setAuthError(false); }}
                style={{ background: 'none', border: 'none', color: 'var(--accent-start)', fontWeight: 700, cursor: 'pointer', textDecoration: 'underline' }}
              >
                {isSignUp ? 'Sign In' : 'Register Here'}
              </button>
            </span>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Student Union Workspace
            </div>
            {currentUser?.isAdmin && (
              <>
                <button
                  onClick={cleanDatabase}
                  title="Completely wipe all collections in Firestore"
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    background: 'rgba(239, 68, 68, 0.15)',
                    color: '#dc2626',
                    border: '1px solid rgba(239, 68, 68, 0.4)',
                    fontWeight: 600,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s'
                  }}
                >
                  🗑️ Wipe Database
                </button>
                <button
                  onClick={seedDatabase}
                  title="Clean up database and seed default test data"
                  style={{
                    padding: '6px 12px',
                    borderRadius: '8px',
                    background: 'rgba(239, 68, 68, 0.1)',
                    color: '#ef4444',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    fontWeight: 600,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    transition: 'all 0.2s'
                  }}
                >
                  ⚡ Reset & Seed Database
                </button>
              </>
            )}
          </div>
          
          {/* Notification Button and dropdown */}
          <div id="notification-wrapper" style={{ position: 'relative' }}>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                transition: 'background-color 0.2s',
                color: 'var(--text-primary)'
              }}
              className="hover-card-bg"
            >
              <LuBell size={20} />
              {unreadCount > 0 && (
                <span style={{
                  position: 'absolute',
                  top: '2px',
                  right: '2px',
                  background: 'var(--accent-start)',
                  color: 'white',
                  borderRadius: '50%',
                  width: '16px',
                  height: '16px',
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div style={{
                position: 'absolute',
                top: '42px',
                right: 0,
                width: '320px',
                background: '#ffffff',
                border: '1px solid var(--border-subtle)',
                borderRadius: '12px',
                boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
                zIndex: 1000,
                padding: '12px 0',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{ padding: '0 16px 8px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      onClick={() => setReadIds(prev => Array.from(new Set([...prev, ...derivedNotifications.map(n => n.id)])))}
                      style={{ background: 'none', border: 'none', color: 'var(--accent-start)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div style={{ maxHeight: '280px', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
                  {derivedNotifications.length === 0 ? (
                    <div style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      No notifications at the moment.
                    </div>
                  ) : (
                    derivedNotifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => markAsRead(n.id)}
                        style={{
                          padding: '10px 16px',
                          borderBottom: '1px solid var(--border-subtle)',
                          cursor: 'pointer',
                          background: n.read ? 'transparent' : 'rgba(156, 27, 47, 0.03)',
                          transition: 'background-color 0.2s',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '2px'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: n.read ? 600 : 750, color: n.read ? 'var(--text-secondary)' : 'var(--text-primary)' }}>{n.title}</span>
                          <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>{n.time}</span>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>{n.message}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="profile" element={<MemberProfile />} />
          <Route path="team" element={<Team />} />
          <Route path="team/:memberId" element={<MemberProfile />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projects/:projectId" element={<ProjectDetail />} />
          <Route path="events" element={<Events />} />
          <Route path="meetings" element={<Meetings />} />
          <Route path="announcements" element={<Announcements />} />
          <Route path="applications" element={currentUser?.isAdmin ? <Applications /> : <Navigate to="" replace />} />
          <Route path="suggestions" element={currentUser?.isAdmin ? <Suggestions /> : <Navigate to="" replace />} />
          <Route path="*" element={<Navigate to="" replace />} />
        </Routes>
      </main>
    </div>
  );
}
