import { NavLink } from 'react-router-dom';
import { LuCalendarDays, LuClock, LuCalendarRange } from 'react-icons/lu';

// Events, Meetings and the Calendar used to be three separate menu items — three
// places to answer one question, "what's happening, when?". They're now one
// "Schedule" item with these tabs. Each tab keeps its own URL (/app/events,
// /app/meetings, /app/calendar), so Telegram deep links and bookmarks still work.
const SCHEDULE_TABS = [
  { to: '/app/events', label: 'Events', icon: <LuCalendarDays /> },
  { to: '/app/meetings', label: 'Meetings', icon: <LuClock /> },
  { to: '/app/calendar', label: 'Calendar', icon: <LuCalendarRange /> },
];

export default function ScheduleTabs({ children }) {
  return (
    <>
      <nav aria-label="Schedule" style={{ display: 'flex', gap: '6px', marginBottom: 'var(--space-md)', borderBottom: '1px solid var(--border-subtle)', overflowX: 'auto' }}>
        {SCHEDULE_TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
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
