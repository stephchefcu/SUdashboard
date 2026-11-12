import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuPlus, LuCalendarDays } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { canAccess, needsApproval } from '../utils/permissions';
import { clickable } from '../utils/helpers';

const HIDDEN_UNLESS_PARTY = ['proposed', 'denied'];

/**
 * A project's events (events whose linkedProjectId is this project), with an
 * "Add event" that opens the Events form already linked to it. Same visibility
 * as the Events page: proposals and denied events only for their people.
 */
export default function ProjectEvents({ project }) {
  const navigate = useNavigate();
  const { events = [], currentUser, settings = {} } = useData();
  const todayStr = new Date().toLocaleDateString('en-CA');

  const { upcoming, past } = useMemo(() => {
    const mine = (Array.isArray(events) ? events : []).filter((e) => e && e.linkedProjectId === project.id
      && (!HIDDEN_UNLESS_PARTY.includes((e.status || '').toLowerCase()) || canAccess(e, currentUser)));
    const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || ''));
    return {
      upcoming: mine.filter((e) => !e.date || e.date >= todayStr).sort(byDate),
      past: mine.filter((e) => e.date && e.date < todayStr).sort(byDate).reverse(),
    };
  }, [events, project.id, currentUser, todayStr]);

  const addLabel = currentUser?.isAdmin || !needsApproval(settings, 'events') ? 'Add event' : 'Propose event';

  const row = (e) => {
    const status = (e.status || 'upcoming').toLowerCase();
    const going = Array.isArray(e.going) ? e.going.length : 0;
    return (
      <div
        key={e.id}
        {...clickable(() => navigate(`/app/events?open=${encodeURIComponent(e.id)}`))}
        aria-label={`Open ${e.title}`}
        className="hover-card-bg"
        style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 14px', borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', cursor: 'pointer' }}
      >
        <LuCalendarDays style={{ color: 'var(--accent-start)', flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 650, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title || 'Untitled event'}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            {e.date ? new Date(e.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : 'No date yet'}
            {e.time && ` · ${e.time}`}
            {e.location && ` · ${e.location}`}
          </div>
        </div>
        {HIDDEN_UNLESS_PARTY.includes(status) ? (
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'capitalize' }}>{status === 'proposed' ? 'Waiting for approval' : 'Denied'}</span>
        ) : going > 0 && (
          <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{going} going</span>
        )}
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>Events</h2>
        <button className="btn-primary" onClick={() => navigate(`/app/events?new=1&project=${encodeURIComponent(project.id)}`)}>
          <LuPlus /> {addLabel}
        </button>
      </div>
      {upcoming.length === 0 && past.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>No events for this project yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {upcoming.map(row)}
          {past.length > 0 && (
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: '12px 0 4px' }}>Past</div>
          )}
          {past.map(row)}
        </div>
      )}
    </div>
  );
}
