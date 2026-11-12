import { useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  LuLayoutDashboard,
  LuUsers,
  LuKanban,
  LuClock,
  LuMegaphone,
  LuChevronsLeft,
  LuMessageSquare,
  LuLogOut,
  LuSettings,
  LuChartColumn,
  LuSun,
  LuMoon,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';

const navItems = [
  { label: 'Overview', icon: <LuLayoutDashboard />, route: '/app' },
  // Team: admins get a Members | Applications tab bar inside (see SectionTabs).
  { label: 'Team', icon: <LuUsers />, route: '/app/team', also: ['/app/applications'] },
  // Projects + Events as one item (tabs inside — see SectionTabs).
  { label: 'Projects & Events', icon: <LuKanban />, route: '/app/projects', also: ['/app/events'] },
  { label: 'Meetings', icon: <LuClock />, route: '/app/meetings' },
  { label: 'Announcements', icon: <LuMegaphone />, route: '/app/announcements' },
  { label: 'Suggestions', icon: <LuMessageSquare />, route: '/app/suggestions' },
  { label: 'Analytics', icon: <LuChartColumn />, route: '/app/analytics', adminOnly: true },
  { label: 'Settings', icon: <LuSettings />, route: '/app/settings', adminOnly: true },
];

export default function Sidebar({ collapsed, onToggle, onSignOut, mobileOpen, onMobileClose }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { applications = [], projects = [], events = [], meetings = [], currentUser, unreadChats = {} } = useData();

  // Sidebar badges surface work that needs attention. Team counts every pending
  // registration for admins (Applications is a tab there). Projects/Events/Meetings
  // count proposals awaiting the current user's approval — admins see all, a
  // manager sees the ones routed to them (proposedTo) — mirroring the notification
  // bell in AdminPortal so the two never disagree.
  const uid = currentUser?.id;
  const isAdmin = currentUser?.isAdmin;
  const awaitingApproval = (list) =>
    list.filter((i) => i.status === 'proposed' && (isAdmin || i.proposedTo === uid)).length;

  // Plus chats with messages the member hasn't seen (see unreadChats).
  const unreadIn = (kind) => Object.keys(unreadChats).filter((k) => k.startsWith(`${kind}_`)).length;

  const badgeCounts = {
    // Projects: project + event proposals and chats together.
    '/app/projects': awaitingApproval(projects) + awaitingApproval(events) + unreadIn('projects') + unreadIn('events'),
    '/app/meetings': awaitingApproval(meetings),
    // Team: pending registrations (only admins load applications).
    '/app/team': isAdmin ? applications.filter((app) => app.status === 'pending').length : 0,
  };

  // Light/dark theme. localStorage is the durable source of truth (the public
  // landing/register pages force the attribute to light, so we can't read it
  // back from <html>). The effect below mirrors the choice onto <html> and
  // persists it; the no-flash script in index.html applies it before first paint.
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('su-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch { /* private mode: fall through */ }
    return 'light';
  });
  useEffect(() => {
    const root = document.documentElement;
    // Freeze transitions across the swap so no var()-based colour gets stuck at
    // its pre-toggle shade (see .theme-switching in index.css), then re-enable
    // after the new styles have painted.
    root.classList.add('theme-switching');
    root.setAttribute('data-theme', theme);
    try { localStorage.setItem('su-theme', theme); } catch { /* private mode: ignore */ }
    // Re-enable transitions once the swap has been applied. setTimeout (not
    // requestAnimationFrame) so the class is always cleared even in a
    // backgrounded tab, where rAF can be paused indefinitely.
    const t = setTimeout(() => root.classList.remove('theme-switching'), 80);
    return () => clearTimeout(t);
  }, [theme]);
  const isDark = theme === 'dark';
  // Animate the light/dark swap: snapshot the current palette, flip the theme
  // inside a view transition, and let ::view-transition-new(root) wipe the new
  // palette in from top to bottom (keyframes in index.css). Falls back to an
  // instant switch when the API is unavailable or the user prefers reduced motion.
  const toggleTheme = () => {
    const next = isDark ? 'light' : 'dark';
    if (typeof document.startViewTransition !== 'function' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTheme(next);
      return;
    }
    document.startViewTransition(() => {
      // Set the attribute imperatively too, so the transition's "after" snapshot
      // is the new theme even if React's effect hasn't flushed yet.
      document.documentElement.setAttribute('data-theme', next);
      flushSync(() => setTheme(next));
    });
  };

  // Navigate and, on mobile, close the slide-in drawer.
  const go = (route) => {
    navigate(route);
    onMobileClose?.();
  };

  const isActive = (route, also = []) => {
    if (route === '/app') return location.pathname === '/app' || location.pathname === '/app/';
    return [route, ...also].some((r) => location.pathname.startsWith(r));
  };

  return (
    <aside className={`sidebar${collapsed ? ' sidebar-collapsed' : ''}${mobileOpen ? ' sidebar-mobile-open' : ''}`}>
      <div className="sidebar-brand" style={{ 
        display: 'flex', 
        flexDirection: collapsed ? 'column' : 'row',
        alignItems: 'center', 
        justifyContent: collapsed ? 'center' : 'space-between', 
        padding: collapsed ? '12px 0' : '16px 16px', 
        marginBottom: '12px',
        minHeight: '60px',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        transition: 'all 0.25s ease'
      }}>
        <div 
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: collapsed ? '0px' : '10px', 
            cursor: 'pointer', 
            overflow: 'hidden',
            transition: 'gap 0.25s ease',
            flex: collapsed ? 'none' : 1,
            minWidth: 0
          }} 
          onClick={collapsed ? onToggle : () => go('/app')}
          title={collapsed ? 'Click logo to expand sidebar' : undefined}
        >
          <img src="/logo.png" alt="Logo" style={{ width: '32px', height: '32px', minWidth: '32px', borderRadius: '6px', flexShrink: 0 }} />
          <span className="sidebar-brand-text" style={{
            fontSize: '1.05rem',
            fontWeight: 600,
            color: 'var(--text-primary)',
            letterSpacing: '-0.02em',
            WebkitTextFillColor: 'var(--text-primary)',
            opacity: collapsed ? 0 : 1,
            width: collapsed ? 0 : 'auto',
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            transition: 'opacity 0.25s ease, width 0.25s ease'
          }}>
            Student Union Team
          </span>
        </div>
        
        {!collapsed && (
          <button
            className="sidebar-toggle"
            onClick={onToggle}
            aria-label="Collapse sidebar"
            style={{ 
              background: 'none', 
              border: 'none', 
              cursor: 'pointer', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              color: 'var(--text-secondary)',
              fontSize: '1.25rem',
              padding: '6px',
              borderRadius: '6px',
              transition: 'all 0.25s ease',
              margin: 0,
              flexShrink: 0
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(15, 23, 42, 0.06)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
            title="Collapse sidebar"
          >
            <LuChevronsLeft />
          </button>
        )}
      </div>

      <nav className="sidebar-nav">
        {navItems.filter(item => !item.adminOnly || currentUser?.isAdmin).map((item) => (
          <button
            key={item.route}
            className={`sidebar-item${isActive(item.route, item.also) ? ' active' : ''}`}
            onClick={() => go(item.route)}
            title={collapsed ? item.label : undefined}
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: collapsed ? 'center' : 'flex-start',
              padding: collapsed ? '10px 0' : '10px 16px', 
              width: '100%', 
              position: 'relative',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              gap: collapsed ? '0px' : '12px',
              transition: 'all 0.2s ease'
            }}
          >
            <span className="sidebar-item-icon" style={{ minWidth: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{item.icon}</span>
            <span style={{ 
              opacity: collapsed ? 0 : 1, 
              width: collapsed ? 0 : 'auto',
              overflow: 'hidden',
              transition: 'opacity 0.2s ease',
              pointerEvents: collapsed ? 'none' : 'auto'
            }}>{item.label}</span>
            {badgeCounts[item.route] > 0 && (
              <span className="sidebar-badge" style={{
                background: 'var(--accent-start)',
                color: 'white',
                borderRadius: '12px',
                padding: '2px 8px',
                fontSize: '0.72rem',
                fontWeight: 700,
                marginLeft: collapsed ? '0' : 'auto',
                position: collapsed ? 'absolute' : 'relative',
                top: collapsed ? '4px' : 'auto',
                right: collapsed ? '4px' : 'auto',
                opacity: 1,
                transition: 'all 0.2s ease'
              }}>
                {badgeCounts[item.route]}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* Bottom Section */}
      <div style={{ marginTop: 'auto', padding: collapsed ? '0 8px' : '0 16px' }}>
        <div style={{ height: '1px', background: 'var(--border-subtle)', marginBottom: '16px' }} />

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: collapsed ? '0px' : '8px',
            width: '100%',
            padding: collapsed ? '8px 0' : '6px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
            background: 'var(--bg-primary)',
            color: 'var(--text-secondary)',
            fontSize: '0.78rem',
            fontWeight: 500,
            cursor: 'pointer',
            transition: 'all 0.25s ease',
            marginBottom: '10px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--border-hover)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--border-subtle)'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
          title={collapsed ? (isDark ? 'Switch to light mode' : 'Switch to dark mode') : undefined}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          <span style={{ minWidth: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.05rem' }}>
            {isDark ? <LuSun /> : <LuMoon />}
          </span>
          <span style={{
            opacity: collapsed ? 0 : 1,
            width: collapsed ? 0 : 'auto',
            overflow: 'hidden',
            transition: 'opacity 0.2s ease',
          }}>{isDark ? 'Light mode' : 'Dark mode'}</span>
        </button>

        {/* Sign Out Button */}
        <button
          onClick={onSignOut}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: collapsed ? '0px' : '8px',
            width: '100%',
            padding: collapsed ? '8px 0' : '6px 12px',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
            background: 'var(--bg-primary)',
            color: 'var(--text-secondary)',
            fontSize: '0.78rem',
            fontWeight: 500,
            cursor: 'pointer',
            transition: 'all 0.25s ease',
            marginBottom: '10px',
            whiteSpace: 'nowrap',
            overflow: 'hidden'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#f87171';
            e.currentTarget.style.color = '#ffffff';
            e.currentTarget.style.borderColor = 'var(--danger)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--bg-primary)';
            e.currentTarget.style.color = 'var(--text-secondary)';
            e.currentTarget.style.borderColor = 'var(--border-subtle)';
          }}
          title={collapsed ? 'Sign Out' : undefined}
        >
          <span style={{ minWidth: '24px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.05rem' }}><LuLogOut /></span>
          <span style={{ 
            opacity: collapsed ? 0 : 1,
            width: collapsed ? 0 : 'auto',
            overflow: 'hidden',
            transition: 'opacity 0.2s ease'
          }}>Sign Out</span>
        </button>
      </div>


    </aside>
  );
}
