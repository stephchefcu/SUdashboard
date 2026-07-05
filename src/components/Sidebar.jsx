import { useLocation, useNavigate } from 'react-router-dom';
import {
  LuLayoutDashboard,
  LuUsers,
  LuKanban,
  LuCalendarDays,
  LuMegaphone,
  LuChevronsLeft,
  LuChevronsRight,
  LuUserCheck,
  LuMessageSquare,
  LuLogOut,
  LuClock,
  LuSettings,
} from 'react-icons/lu';
import { useData } from '../context/DataContext';

const navItems = [
  { label: 'Overview', icon: <LuLayoutDashboard />, route: '/app' },
  { label: 'Team', icon: <LuUsers />, route: '/app/team' },
  { label: 'Projects', icon: <LuKanban />, route: '/app/projects' },
  { label: 'Events', icon: <LuCalendarDays />, route: '/app/events' },
  { label: 'Meetings', icon: <LuClock />, route: '/app/meetings' },
  { label: 'Announcements', icon: <LuMegaphone />, route: '/app/announcements' },
  { label: 'Applications', icon: <LuUserCheck />, route: '/app/applications', adminOnly: true },
  { label: 'Suggestions', icon: <LuMessageSquare />, route: '/app/suggestions', adminOnly: true },
  { label: 'Settings', icon: <LuSettings />, route: '/app/settings', adminOnly: true },
];

export default function Sidebar({ collapsed, onToggle, onSignOut }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { applications = [], currentUser } = useData();

  const pendingCount = applications.filter((app) => app.status === 'pending').length;

  const isActive = (route) => {
    if (route === '/app') return location.pathname === '/app' || location.pathname === '/app/';
    return location.pathname.startsWith(route);
  };

  const isProfileActive = location.pathname === '/app/profile';

  const getInitials = (name) => {
    if (!name) return 'SU';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const currentMember = currentUser || {
    name: 'SU Member',
    role: 'Member',
  };

  return (
    <aside className={`sidebar${collapsed ? ' sidebar-collapsed' : ''}`}>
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
          onClick={collapsed ? onToggle : () => navigate('/app')}
          title={collapsed ? 'Click logo to expand sidebar' : undefined}
        >
          <img src="/logo.png" alt="Logo" style={{ width: '32px', height: '32px', minWidth: '32px', borderRadius: '6px', flexShrink: 0 }} />
          <span className="sidebar-brand-text" style={{ 
            fontSize: '1.05rem', 
            fontWeight: 600, 
            color: '#0f172a', 
            letterSpacing: '-0.02em', 
            WebkitTextFillColor: '#0f172a',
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
        
        {!collapsed ? (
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
        ) : (
          <button
            onClick={onToggle}
            aria-label="Expand sidebar"
            style={{ 
              background: 'none', 
              border: 'none', 
              cursor: 'pointer', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              color: 'var(--text-secondary)',
              fontSize: '1.15rem',
              padding: '4px',
              borderRadius: '6px',
              transition: 'all 0.25s ease',
              marginTop: '6px'
            }}
            onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(15, 23, 42, 0.06)'}
            onMouseLeave={(e) => e.currentTarget.style.background = 'none'}
            title="Expand sidebar"
          >
            <LuChevronsRight />
          </button>
        )}
      </div>

      <nav className="sidebar-nav">
        {navItems.filter(item => !item.adminOnly || currentUser?.isAdmin).map((item) => (
          <button
            key={item.route}
            className={`sidebar-item${isActive(item.route) ? ' active' : ''}`}
            onClick={() => navigate(item.route)}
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
            {item.label === 'Applications' && pendingCount > 0 && (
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
                {pendingCount}
              </span>
            )}
          </button>
        ))}
      </nav>

      {/* Account Section at the bottom */}
      <div style={{ marginTop: 'auto', padding: collapsed ? '0 8px' : '0 16px' }}>
        <div style={{ height: '1px', background: 'var(--border-subtle)', marginBottom: '16px' }} />
        
        <div 
          onClick={() => navigate('/app/profile')}
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: collapsed ? '0px' : '12px', 
            padding: collapsed ? '10px 0' : '10px 12px', 
            borderRadius: '8px', 
            background: isProfileActive ? 'var(--bg-tertiary)' : (collapsed ? 'transparent' : 'var(--bg-secondary)'),
            border: (collapsed || isProfileActive) ? 'none' : '1px solid var(--border-subtle)',
            marginBottom: '10px',
            cursor: 'pointer',
            transition: 'all 0.25s ease',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            position: 'relative'
          }}
          onMouseEnter={(e) => {
            if (!isProfileActive) e.currentTarget.style.background = 'var(--bg-tertiary)';
          }}
          onMouseLeave={(e) => {
            if (!isProfileActive) e.currentTarget.style.background = collapsed ? 'transparent' : 'var(--bg-secondary)';
          }}
          title={collapsed ? 'View Profile' : undefined}
        >
          {isProfileActive && (
            <div style={{
              position: 'absolute',
              left: 0,
              top: '50%',
              transform: 'translateY(-50%)',
              width: '3px',
              height: '60%',
              borderRadius: '0 3px 3px 0',
              background: 'var(--text-primary)'
            }} />
          )}
          {/* Member Avatar */}
          <div style={{
            width: '32px',
            height: '32px',
            minWidth: '32px',
            borderRadius: '50%',
            background: 'var(--accent-start)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '0.85rem',
            fontWeight: 700,
            flexShrink: 0
          }}>
            {getInitials(currentMember.name)}
          </div>
          
          <div style={{ 
            overflow: 'hidden', 
            textOverflow: 'ellipsis', 
            whiteSpace: 'nowrap', 
            opacity: collapsed ? 0 : 1,
            width: collapsed ? 0 : 'auto',
            transition: 'opacity 0.2s ease'
          }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.2 }}>
              {currentMember.name}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              {currentMember.role}
            </div>
          </div>
        </div>

        {/* Sign Out Button below it */}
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
            e.currentTarget.style.borderColor = '#ef4444';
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
