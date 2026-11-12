import { NavLink } from 'react-router-dom';
import { LuKanban, LuCalendarDays } from 'react-icons/lu';

// Events are part of the union's project work, so they sit next to Projects
// under one menu item (Meetings have their own). Each tab keeps its own URL
// (/app/projects, /app/events), so Telegram deep links and bookmarks still work.
const PROJECTS_TABS = [
  { to: '/app/projects', label: 'Projects', icon: <LuKanban /> },
  { to: '/app/events', label: 'Events', icon: <LuCalendarDays /> },
];

export default function ProjectsTabs({ children }) {
  return (
    <>
      <nav aria-label="Projects and events" style={{ display: 'flex', gap: '6px', marginBottom: 'var(--space-md)', borderBottom: '1px solid var(--border-subtle)', overflowX: 'auto' }}>
        {PROJECTS_TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end
            style={({ isActive }) => ({
              display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '10px 14px', marginBottom: '-1px',
              fontSize: '0.88rem', fontWeight: isActive ? 700 : 600, whiteSpace: 'nowrap', textDecoration: 'none',
              color: isActive ? 'var(--accent-start)' : 'var(--text-secondary)',
              borderBottom: `2px solid ${isActive ? 'var(--accent-start)' : 'transparent'}`,
            })}
          >
            {t.icon} {t.label}
          </NavLink>
        ))}
      </nav>
      {children}
    </>
  );
}
