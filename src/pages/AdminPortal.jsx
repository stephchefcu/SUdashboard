import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { Routes, Route, Navigate, Link, useNavigate } from 'react-router-dom';
import { LuBell } from 'react-icons/lu';
import { getInitials } from '../utils/helpers';
import Sidebar from '../components/Sidebar';
import { useData } from '../context/DataContext';

// Lazy-load route pages so they are code-split out of the initial bundle.
const Dashboard = lazy(() => import('./Dashboard'));
const Team = lazy(() => import('./Team'));
const Projects = lazy(() => import('./Projects'));
const Events = lazy(() => import('./Events'));
const Announcements = lazy(() => import('./Announcements'));
const Applications = lazy(() => import('./Applications'));
const Suggestions = lazy(() => import('./Suggestions'));
const MemberProfile = lazy(() => import('./MemberProfile'));
const Meetings = lazy(() => import('./Meetings'));
const ProjectDetail = lazy(() => import('./ProjectDetail'));
const Settings = lazy(() => import('./Settings'));
const Analytics = lazy(() => import('./Analytics'));

export default function AdminPortal() {
  const { applications = [], suggestions = [], announcements = [], meetings = [], projects = [], events = [], currentUser, authLoading, login, register, logout, resetPassword } = useData();
  const navigate = useNavigate();

  // Notification States
  const [showNotifications, setShowNotifications] = useState(false);
  const [readIds, setReadIds] = useState(() => {
    try {
      const saved = localStorage.getItem('su-read-notifications');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });
  const [clearedIds, setClearedIds] = useState(() => {
    try {
      const saved = localStorage.getItem('su-cleared-notifications');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('su-read-notifications', JSON.stringify(readIds));
    } catch (e) {}
  }, [readIds]);

  useEffect(() => {
    try {
      localStorage.setItem('su-cleared-notifications', JSON.stringify(clearedIds));
    } catch (e) {}
  }, [clearedIds]);

  const derivedNotifications = useMemo(() => {
    const list = [];
    
    // 1. Admin-only notifications (Pending Applications & Suggestions)
    if (currentUser?.isAdmin) {
      (applications || []).filter(a => a.status === 'pending').forEach(a => {
        list.push({
          id: `app-${a.id}`,
          title: 'Pending Registration',
          message: `${a.name} applied for ${a.department}.`,
          read: readIds.includes(`app-${a.id}`),
          time: 'Pending',
          path: '/app/applications'
        });
      });

      (suggestions || []).forEach(s => {
        const msg = s.message || '';
        list.push({
          id: `sug-${s.id}`,
          title: `Feedback: ${s.title || 'New suggestion'}`,
          message: `${s.name || 'Someone'}: "${msg.substring(0, 45)}${msg.length > 45 ? '...' : ''}"`,
          read: readIds.includes(`sug-${s.id}`),
          time: 'Feedback',
          path: '/app/suggestions'
        });
      });
    }

    // 2. Announcements (for everyone)
    (announcements || []).slice(0, 5).forEach(ann => {
      list.push({
        id: `ann-${ann.id}`,
        title: `Announcement: ${ann.title || 'New Notice'}`,
        message: `${(ann.content || ann.message || '').substring(0, 55)}...`,
        read: readIds.includes(`ann-${ann.id}`),
        time: 'Announcement',
        path: '/app/announcements'
      });
    });

    // 3. Upcoming Meetings — only ones the user is actually part of (attendee,
    // organizer, proposer, or admin), matching the Meetings page visibility.
    // Proposals are handled separately below so they only reach the approver.
    (meetings || []).filter(m => m.status !== 'proposed' && (
      currentUser?.isAdmin ||
      m.organizer === currentUser?.id ||
      m.proposedBy === currentUser?.id ||
      (Array.isArray(m.attendees) && m.attendees.includes(currentUser?.id))
    )).slice(0, 4).forEach(m => {
      list.push({
        id: `meet-${m.id}`,
        title: `Meeting: ${m.title || 'Untitled'}`,
        message: `${m.date || 'Upcoming'} at ${m.startTime || ''} • ${m.location || 'Campus'}`,
        read: readIds.includes(`meet-${m.id}`),
        time: 'Meeting',
        path: '/app/meetings'
      });
    });

    // 3b. Meeting proposals awaiting the current user's approval (manager/admin).
    (meetings || []).filter(m => m.status === 'proposed' && (currentUser?.isAdmin || m.proposedTo === currentUser?.id)).forEach(m => {
      list.push({
        id: `meetprop-${m.id}`,
        title: 'Meeting Proposal',
        message: `${m.title || 'Untitled'} — awaiting your approval`,
        read: readIds.includes(`meetprop-${m.id}`),
        time: 'Proposal',
        path: '/app/meetings'
      });
    });

    // 4. Assigned Projects (for current user)
    (projects || []).filter(p => p.status !== 'done' && (p.assignedMembers?.includes(currentUser?.id) || p.assignedMembers?.includes(currentUser?.name))).forEach(p => {
      list.push({
        id: `proj-${p.id}`,
        title: `Assigned Project: ${p.title || 'Untitled'}`,
        message: `Status: ${p.status || 'in-progress'} • Priority: ${p.priority || 'medium'}`,
        read: readIds.includes(`proj-${p.id}`),
        time: 'Project',
        path: `/app/projects`
      });
    });

    // 4b. Project proposals awaiting the current user's approval (manager/admin)
    (projects || []).filter(p => p.status === 'proposed' && (currentUser?.isAdmin || p.proposedTo === currentUser?.id)).forEach(p => {
      list.push({
        id: `projprop-${p.id}`,
        title: 'Project Proposal',
        message: `${p.title || 'Untitled'} — awaiting your approval`,
        read: readIds.includes(`projprop-${p.id}`),
        time: 'Proposal',
        path: '/app/projects'
      });
    });

    // 5. Event proposals awaiting the current user's approval (manager/admin)
    (events || []).filter(ev => ev.status === 'proposed' && (currentUser?.isAdmin || ev.proposedTo === currentUser?.id)).forEach(ev => {
      list.push({
        id: `evtprop-${ev.id}`,
        title: 'Event Proposal',
        message: `${ev.title || 'Untitled'} — awaiting your approval`,
        read: readIds.includes(`evtprop-${ev.id}`),
        time: 'Proposal',
        path: '/app/events'
      });
    });

    return list.filter(n => !clearedIds.includes(n.id));
  }, [applications, suggestions, announcements, meetings, projects, events, currentUser, readIds, clearedIds]);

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
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [collapsed, setCollapsed] = useState(false);

  const handleAuth = async (e) => {
    e.preventDefault();
    try {
      setAuthError('');
      setAuthNotice('');
      await login(username.trim(), password);
    } catch (err) {
      console.error('Auth error:', err);
      setAuthError(err.message || 'Invalid email or password. Please try again.');
    }
  };

  const handleForgotPassword = async () => {
    setAuthError('');
    setAuthNotice('');
    const email = (username || '').trim();
    if (!email) {
      setAuthError('Enter your email above first, then click "Forgot password".');
      return;
    }
    try {
      await resetPassword(email);
      setAuthNotice(`Password reset email sent to ${email}. Check your inbox.`);
    } catch (err) {
      console.error('Password reset error:', err);
      setAuthNotice(`If an account exists for ${email}, a reset email has been sent.`);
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
            <h2 className="admin-login-title">Workspace Sign In</h2>
            <p className="admin-login-subtitle">Student Union Team Control Center</p>
          </div>

          <form onSubmit={handleAuth} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Email</label>
              <input
                type="email"
                placeholder="you@university.edu"
                value={username}
                onChange={(e) => { setUsername(e.target.value); setAuthError(''); }}
                style={{ margin: 0 }}
                className={`form-input ${authError ? 'input-error' : ''}`}
                autoFocus
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Password</label>
              <input
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => { setPassword(e.target.value); setAuthError(''); }}
                style={{ margin: 0 }}
                className={`form-input ${authError ? 'input-error' : ''}`}
                required
              />
            </div>

            {authError && (
              <p style={{ fontSize: '0.82rem', color: 'var(--color-urgent)', margin: 0, fontWeight: 500, textAlign: 'center', animation: 'shake 0.3s' }}>
                {typeof authError === 'string' ? authError : 'Invalid email or password. Please try again.'}
              </p>
            )}

            {authNotice && (
              <p style={{ fontSize: '0.82rem', color: 'var(--color-done, #10b981)', margin: 0, fontWeight: 500, textAlign: 'center' }}>
                {authNotice}
              </p>
            )}

            <button
              type="submit"
              className="btn-primary admin-login-btn"
              style={{ width: '100%', padding: '12px', background: 'var(--accent-start)', color: '#ffffff', fontWeight: 600, fontSize: '0.9rem', border: 'none', cursor: 'pointer', marginTop: '4px', borderRadius: '8px' }}
            >
              Sign In
            </button>

            <button
              type="button"
              onClick={handleForgotPassword}
              style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', marginTop: '-4px' }}
            >
              Forgot password?
            </button>
          </form>

          <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)', textAlign: 'center' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Don't have an account?{' '}
              <Link to="/register" style={{ color: 'var(--accent-start)', fontWeight: 700, textDecoration: 'underline' }}>
                Register Here
              </Link>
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
              {currentUser?.name ? `${currentUser.name}'s Workspace` : 'Student Union Workspace'}
            </div>
          </div>
          
          {/* Header Right Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            {/* Notification Button and dropdown */}
            <div id="notification-wrapper" style={{ position: 'relative' }}>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
              aria-haspopup="true"
              aria-expanded={showNotifications}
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
                  <div style={{ display: 'flex', gap: '10px' }}>
                    {unreadCount > 0 && (
                      <button
                        onClick={() => setReadIds(prev => Array.from(new Set([...prev, ...derivedNotifications.map(n => n.id)])))}
                        style={{ background: 'none', border: 'none', color: 'var(--accent-start)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Mark all read
                      </button>
                    )}
                    {derivedNotifications.length > 0 && (
                      <button
                        onClick={() => setClearedIds(prev => Array.from(new Set([...prev, ...derivedNotifications.map(n => n.id)])))}
                        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Clear all
                      </button>
                    )}
                  </div>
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
                        onClick={() => {
                          markAsRead(n.id);
                          if (n.path) navigate(n.path);
                          setShowNotifications(false);
                        }}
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

            {/* Clickable Profile Badge */}
            <div
              onClick={() => navigate('/app/profile')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '4px 12px 4px 4px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '24px',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
              }}
              className="hover-card-bg"
              title="View Profile"
            >
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: 'var(--accent-start)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '0.8rem',
                overflow: 'hidden'
              }}>
                {currentUser?.avatar ? (
                  <img src={currentUser.avatar} alt={currentUser.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  getInitials(currentUser?.name || 'SU')
                )}
              </div>
              <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                {currentUser?.name || 'Profile'}
              </span>
            </div>
          </div>
        </div>

        <Suspense fallback={<div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-secondary)', fontWeight: 600 }}>Loading…</div>}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="profile" element={<MemberProfile />} />
            <Route path="profile/:memberId" element={<MemberProfile />} />
            <Route path="team" element={<Team />} />
            <Route path="team/:memberId" element={<MemberProfile />} />
            <Route path="members/*" element={<Navigate to="/app/team" replace />} />
            <Route path="projects" element={<Projects />} />
            <Route path="projects/:projectId" element={<ProjectDetail />} />
            <Route path="events" element={<Events />} />
            <Route path="meetings" element={<Meetings />} />
            <Route path="announcements" element={<Announcements />} />
            <Route path="applications" element={currentUser?.isAdmin ? <Applications /> : <Navigate to="" replace />} />
            <Route path="suggestions" element={<Suggestions />} />
            <Route path="analytics" element={currentUser?.isAdmin ? <Analytics /> : <Navigate to="" replace />} />
            <Route path="settings" element={currentUser?.isAdmin ? <Settings /> : <Navigate to="" replace />} />
            <Route path="*" element={<Navigate to="" replace />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
