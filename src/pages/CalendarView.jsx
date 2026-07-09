import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuCalendarDays, LuClock, LuFlag } from 'react-icons/lu';
import Calendar from '../components/Calendar';
import { useData } from '../context/DataContext';

const TYPES = {
  event: { label: 'Events', color: '#3b82f6', icon: <LuCalendarDays /> },
  meeting: { label: 'Meetings', color: '#8b5cf6', icon: <LuClock /> },
  deadline: { label: 'Project deadlines', color: '#ef4444', icon: <LuFlag /> },
};

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Unified calendar: events + meetings + project deadlines in one month view,
// with a personal ("My calendar") scope, per-type filters and a day panel.
export default function CalendarView() {
  const { events = [], meetings = [], projects = [], currentUser } = useData();
  const navigate = useNavigate();
  const [scope, setScope] = useState('mine'); // 'mine' | 'all'
  const [filters, setFilters] = useState({ event: true, meeting: true, deadline: true });
  const [selectedDate, setSelectedDate] = useState(new Date());

  // Ids this member might be referenced by (id/uid/name/username).
  const myIds = useMemo(
    () => [currentUser?.id, currentUser?.uid, currentUser?.name, currentUser?.username].filter(Boolean),
    [currentUser]
  );

  const allItems = useMemo(() => {
    const out = [];
    events.forEach((e) => {
      if (e?.date) out.push({ id: e.id, type: 'event', title: e.title, date: e.date, time: e.time, category: e.category, color: TYPES.event.color, location: e.location, to: '/app/events', mine: myIds.includes(e.organizer) || (Array.isArray(e.assignedMembers) && e.assignedMembers.some((a) => myIds.includes(a))) });
    });
    meetings.forEach((m) => {
      if (m?.date) out.push({ id: m.id, type: 'meeting', title: m.title, date: m.date, time: m.startTime, category: 'meeting', color: TYPES.meeting.color, location: m.location, to: '/app/meetings', mine: myIds.includes(m.organizer) || (Array.isArray(m.attendees) && m.attendees.some((a) => myIds.includes(a))) });
    });
    projects.forEach((p) => {
      if (p?.dueDate) out.push({ id: p.id, type: 'deadline', title: p.title, date: p.dueDate, category: 'deadline', color: TYPES.deadline.color, to: `/app/projects/${p.id}`, mine: myIds.includes(p.createdBy) || (Array.isArray(p.assignedMembers) && p.assignedMembers.some((a) => myIds.includes(a))) });
    });
    return out;
  }, [events, meetings, projects, myIds]);

  const scopedItems = useMemo(
    () => (scope === 'mine' ? allItems.filter((i) => i.mine) : allItems),
    [allItems, scope]
  );

  const visibleItems = useMemo(() => scopedItems.filter((i) => filters[i.type]), [scopedItems, filters]);

  const dayItems = useMemo(
    () => visibleItems
      .filter((i) => { const d = new Date(i.date); return !isNaN(d) && sameDay(d, selectedDate); })
      .sort((a, b) => (a.time || '').localeCompare(b.time || '')),
    [visibleItems, selectedDate]
  );

  const toggle = (t) => setFilters((f) => ({ ...f, [t]: !f[t] }));

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <div className="page-header" style={{ marginBottom: 'var(--space-md)' }}>
        <h1>Calendar</h1>
        <p>Events, meetings and project deadlines in one place.</p>
      </div>

      {/* Scope: My calendar vs everyone's */}
      <div className="view-toggle" style={{ marginBottom: 'var(--space-md)', display: 'inline-flex' }}>
        <button className={`view-toggle-btn ${scope === 'mine' ? 'active' : ''}`} onClick={() => setScope('mine')}>My calendar</button>
        <button className={`view-toggle-btn ${scope === 'all' ? 'active' : ''}`} onClick={() => setScope('all')}>All</button>
      </div>
      {scope === 'mine' && !allItems.some((i) => i.mine) && (
        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0 0 var(--space-md)' }}>
          Nothing on your calendar yet.{' '}
          <button type="button" onClick={() => setScope('all')} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent-start)', fontWeight: 600, cursor: 'pointer' }}>
            View everyone's →
          </button>
        </p>
      )}

      {/* Type filters */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: 'var(--space-lg)' }}>
        {Object.entries(TYPES).map(([key, meta]) => {
          const on = filters[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggle(key)}
              aria-pressed={on}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '6px 12px', borderRadius: '999px',
                border: `1.5px solid ${on ? meta.color : 'var(--border-subtle)'}`,
                background: on ? `${meta.color}14` : 'transparent',
                color: on ? meta.color : 'var(--text-muted)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer',
              }}
            >
              <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: meta.color, opacity: on ? 1 : 0.4 }} />
              {meta.label}
            </button>
          );
        })}
      </div>

      {/* Compact calendar (left, capped width) + selected-day panel (right) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 360px) 1fr', gap: 'var(--space-lg)', alignItems: 'start' }}>
        <Calendar events={visibleItems} onDateClick={setSelectedDate} selectedDate={selectedDate} />

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '20px' }}>
          <h3 style={{ fontSize: '0.98rem', fontWeight: 650, margin: '0 0 14px', color: 'var(--text-primary)' }}>
            {selectedDate.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </h3>
          {dayItems.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {dayItems.map((i) => (
                <div
                  key={`${i.type}-${i.id}`}
                  onClick={() => navigate(i.to)}
                  className="hover-card-bg"
                  style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', cursor: 'pointer', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border-subtle)', borderLeft: `3px solid ${TYPES[i.type].color}` }}
                >
                  <span style={{ color: TYPES[i.type].color, fontSize: '1rem', display: 'flex', marginTop: '1px' }}>{TYPES[i.type].icon}</span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>{i.title || 'Untitled'}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {[TYPES[i.type].label.replace(/s$/, ''), i.time, i.location].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '12px 0' }}>
              {scope === 'mine' ? "Nothing of yours on this day." : 'Nothing scheduled for this day.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
