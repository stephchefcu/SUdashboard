import { useState, useEffect, useLayoutEffect, useMemo, Suspense } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { LuBell, LuMenu, LuKanban, LuCalendarDays, LuUsers, LuUserCheck } from 'react-icons/lu';
import { getInitials, clickable } from '../utils/helpers';
import Sidebar from '../components/Sidebar';
import MobileTabBar from '../components/MobileTabBar';
import useUsageTracking from '../hooks/useUsageTracking';
import GlobalSearch from '../components/GlobalSearch';
import WelcomeOverlay, { takeWelcomeSlot } from '../components/WelcomeOverlay';
import { useSession, usePeople, useWork, useActions } from '../context/DataContext';
import SectionTabs from '../components/SectionTabs';
import OrphanAlert from '../components/OrphanAlert';
import { PageSkeleton } from '../components/ui';
import { lazyPage } from '../utils/chunkReload';
import { liveNotices } from '../utils/notices';

// Lazy-load route pages so they are code-split out of the initial bundle.
const Dashboard = lazyPage(() => import('./Dashboard'));
const Team = lazyPage(() => import('./Team'));
const Projects = lazyPage(() => import('./Projects'));
const Events = lazyPage(() => import('./Events'));
const Applications = lazyPage(() => import('./Applications'));
const Suggestions = lazyPage(() => import('./Suggestions'));
const MemberProfile = lazyPage(() => import('./MemberProfile'));
const Meetings = lazyPage(() => import('./Meetings'));
const Department = lazyPage(() => import('./Department'));
const TermHandover = lazyPage(() => import('./TermHandover'));
const ProjectDetail = lazyPage(() => import('./ProjectDetail'));
const Settings = lazyPage(() => import('./Settings'));
const Analytics = lazyPage(() => import('./Analytics'));
const YourDepartment = lazyPage(() => import('./YourDepartment'));

// Projects and Events: one menu item ("Projects & Events") with tabs.
const PROJECT_TABS = [
  { to: '/app/projects', label: 'Projects', icon: <LuKanban /> },
  { to: '/app/events', label: 'Events', icon: <LuCalendarDays /> },
];

export default function AdminPortal() {
  const { currentUser, authLoading, dataReady } = useSession();
  const { applications = [], suggestions = [] } = usePeople();
  const { notices = [], meetings = [], projects = [], events = [] } = useWork();
  const { logout, subscribeNotificationState, saveNotificationState, recordUsage } = useActions();
  const notifUid = currentUser?.id;
  const navigate = useNavigate();
  const location = useLocation();
  // Team: admins also get an Applications tab (new members arrive there), which
  // replaced Applications' own menu item. Members just see the Team page.
  const pendingApplications = applications.filter((a) => a?.status === 'pending').length;
  const teamSection = (page) => (currentUser?.isAdmin ? (
    <SectionTabs label="Team" tabs={[
      { to: '/app/team', label: 'Members', icon: <LuUsers /> },
      { to: '/app/applications', label: 'Applications', icon: <LuUserCheck />, badge: pendingApplications },
    ]}>{page}</SectionTabs>
  ) : page);
  // Website usage for Analytics (time spent, pages, devices) — see utils/usage.js.
  useUsageTracking(currentUser?.id, location.pathname, recordUsage);

  // Notification States
  const [showNotifications, setShowNotifications] = useState(false);
  const [readIds, setReadIds] = useState(() => {
    try {
      const saved = localStorage.getItem('su-read-notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [clearedIds, setClearedIds] = useState(() => {
    try {
      const saved = localStorage.getItem('su-cleared-notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('su-read-notifications', JSON.stringify(readIds));
    } catch {}
  }, [readIds]);

  useEffect(() => {
    try {
      localStorage.setItem('su-cleared-notifications', JSON.stringify(clearedIds));
    } catch {}
  }, [clearedIds]);

  // Sync notification read/cleared state from Firestore so it's consistent across
  // this member's devices. Merge (union) incoming ids into local state — the sets
  // only ever grow, so this can't lose a read made on another device. In local
  // (no-Firebase) mode this is a no-op and localStorage stays the source of truth.
  useEffect(() => {
    if (!notifUid || !subscribeNotificationState) return;
    const unsub = subscribeNotificationState(notifUid, (data) => {
      if (!data) return;
      if (Array.isArray(data.readIds)) setReadIds((prev) => Array.from(new Set([...prev, ...data.readIds])));
      if (Array.isArray(data.clearedIds)) setClearedIds((prev) => Array.from(new Set([...prev, ...data.clearedIds])));
    });
    return () => unsub && unsub();
  }, [notifUid, subscribeNotificationState]);

  const derivedNotifications = useMemo(() => {
    const list = [];
    
    // 1. Admin-only notifications (Pending Applications & Suggestions)
    if (currentUser?.isAdmin) {
      (applications || []).filter(a => a.status === 'pending').forEach(a => {
        list.push({
          id: `app-${a.id}`,
          title: 'Pending registration',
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

    // 2. Dashboard notices showing now (for everyone)
    liveNotices(notices).slice(0, 5).forEach((n) => {
      const body = n.body || '';
      list.push({
        id: `notice-${n.id}`,
        title: `Notice: ${n.title}`,
        message: body.length > 55 ? `${body.substring(0, 55)}…` : body,
        read: readIds.includes(`notice-${n.id}`),
        time: 'Notice',
        path: '/app'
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
        title: 'Meeting proposal',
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
        title: `Assigned project: ${p.title || 'Untitled'}`,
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
        title: 'Project proposal',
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
        title: 'Event proposal',
        message: `${ev.title || 'Untitled'} — awaiting your approval`,
        read: readIds.includes(`evtprop-${ev.id}`),
        time: 'Proposal',
        path: '/app/events'
      });
    });

    return list.filter(n => !clearedIds.includes(n.id));
  }, [applications, suggestions, notices, meetings, projects, events, currentUser, readIds, clearedIds]);

  const unreadCount = useMemo(() => derivedNotifications.filter(n => !n.read).length, [derivedNotifications]);

  const markAsRead = (id) => {
    if (readIds.includes(id)) return;
    const next = [...readIds, id];
    setReadIds(next);
    saveNotificationState?.(notifUid, { readIds: next });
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

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // The WELCOME splash belongs to members who are actually in the system, so it
  // fires only here — never on the public landing page — and only once the
  // workspace genuinely has its data. Greeting someone over a screen of empty
  // lists is worse than not greeting them at all.
  //
  // Both conditions carry weight: currentUser is non-null only for an APPROVED
  // account, and dataReady waits for every approved-only subscription to deliver
  // its first snapshot. takeWelcomeSlot() is a once-per-page-load latch, so this
  // still cannot fire twice in one visit.
  //
  // useLayoutEffect so the splash is in the DOM before the browser paints the
  // frame that satisfied the condition, instead of one frame after it.
  const [showWelcome, setShowWelcome] = useState(false);
  useLayoutEffect(() => {
    if (!currentUser || !dataReady) return;
    if (takeWelcomeSlot()) setShowWelcome(true);
  }, [currentUser, dataReady]);

  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  if (authLoading) {
    return (
      <div className="main-content" style={{ marginLeft: 0 }}>
        <PageSkeleton />
      </div>
    );
  }


  // Unauthenticated visitors are sent to the public landing page, which hosts
  // the single sign-in form. (No separate login card here.)
  if (!currentUser) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="app-layout">
      {/* Renders OVER the workspace, never instead of it — the dashboard mounts
          and loads behind the splash, so this costs no time to first data. */}
      {showWelcome && (
        <WelcomeOverlay name={currentUser?.name} onDone={() => setShowWelcome(false)} />
      )}
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        onSignOut={handleLogout}
        mobileOpen={mobileNavOpen}
        onMobileClose={() => setMobileNavOpen(false)}
      />
      <MobileTabBar onMore={() => setMobileNavOpen(true)} />
      {/* Backdrop behind the mobile slide-in drawer */}
      {mobileNavOpen && (
        <div className="mobile-nav-backdrop" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
      )}
      <main className={`main-content ${collapsed ? 'sidebar-is-collapsed' : ''}`}>

        {/* Clean Header Bar */}
        <div className="app-topbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '16px', marginBottom: '24px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              className="mobile-only"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)', padding: '4px', borderRadius: 'var(--radius-md)', alignItems: 'center', justifyContent: 'center' }}
            >
              <LuMenu size={24} />
            </button>
            <div className="desktop-only" style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {currentUser?.name ? `${currentUser.name}'s Workspace` : 'Student Union Workspace'}
            </div>
          </div>

          {/* Global search (hidden on phones to keep the header uncluttered) */}
          <div className="desktop-only" style={{ flex: 1, justifyContent: 'center', padding: '0 16px', minWidth: 0 }}>
            <GlobalSearch />
          </div>

          {/* Header Right Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            {/* Notification Button and dropdown */}
            <div id="notification-wrapper" style={{ position: 'relative' }}>
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              aria-label={unreadCount > 0 ? `${unreadCount} unread notifications` : 'Notifications'}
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
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-card)',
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
                        onClick={() => {
                          const next = Array.from(new Set([...readIds, ...derivedNotifications.map(n => n.id)]));
                          setReadIds(next);
                          saveNotificationState?.(notifUid, { readIds: next });
                        }}
                        style={{ background: 'none', border: 'none', color: 'var(--accent-text)', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Mark all read
                      </button>
                    )}
                    {derivedNotifications.length > 0 && (
                      <button
                        onClick={() => {
                          const next = Array.from(new Set([...clearedIds, ...derivedNotifications.map(n => n.id)]));
                          setClearedIds(next);
                          saveNotificationState?.(notifUid, { clearedIds: next });
                        }}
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
                        {...clickable(() => {
                          markAsRead(n.id);
                          if (n.path) navigate(n.path);
                          setShowNotifications(false);
                        })}
                        style={{
                          padding: '10px 16px',
                          borderBottom: '1px solid var(--border-subtle)',
                          cursor: 'pointer',
                          background: n.read ? 'transparent' : 'var(--accent-soft)',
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
              {...clickable(() => navigate('/app/profile'))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '4px 12px 4px 4px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-xl)',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
              }}
              className="hover-card-bg"
              title="View profile"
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
              <span className="desktop-only" style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                {currentUser?.name || 'Profile'}
              </span>
            </div>
          </div>
        </div>

        {/* Admin-only; renders nothing unless syncDirectory flagged an account. */}
        <OrphanAlert />

        {/* Until the workspace's data has arrived, a page-shaped placeholder —
            not the pages themselves, which would flash "No projects yet". */}
        {!dataReady ? <PageSkeleton /> : (
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="profile" element={<MemberProfile />} />
            <Route path="profile/:memberId" element={<MemberProfile />} />
            <Route path="team" element={teamSection(<Team />)} />
            <Route path="team/:memberId" element={<MemberProfile />} />
            <Route path="departments/:name" element={<Department />} />
            <Route path="your-department" element={<YourDepartment />} />
            <Route path="your-department/:regionId" element={<YourDepartment />} />
            <Route path="members/*" element={<Navigate to="/app/team" replace />} />
            {/* Projects and Events: one menu item with tabs; each keeps its own URL. */}
            <Route path="projects" element={<SectionTabs label="Projects and events" tabs={PROJECT_TABS}><Projects /></SectionTabs>} />
            <Route path="projects/:projectId" element={<ProjectDetail />} />
            <Route path="events" element={<SectionTabs label="Projects and events" tabs={PROJECT_TABS}><Events /></SectionTabs>} />
            <Route path="meetings" element={<Meetings />} />
            {/* Old Schedule / shared Calendar links (bookmarks, old bot messages). */}
            <Route path="schedule" element={<Navigate to="/app/events" replace />} />
            <Route path="calendar" element={<Navigate to="/app/meetings" replace />} />
            <Route path="announcements" element={<Navigate to="/app" replace />} />
            <Route path="applications" element={currentUser?.isAdmin ? teamSection(<Applications />) : <Navigate to="" replace />} />
            <Route path="suggestions" element={<Suggestions />} />
            <Route path="analytics" element={currentUser?.isAdmin ? <Analytics /> : <Navigate to="" replace />} />
            <Route path="settings" element={currentUser?.isAdmin ? <Settings /> : <Navigate to="" replace />} />
            <Route path="handover" element={currentUser?.isAdmin ? <TermHandover /> : <Navigate to="" replace />} />
            <Route path="*" element={<Navigate to="" replace />} />
          </Routes>
        </Suspense>
        )}
      </main>
    </div>
  );
}
