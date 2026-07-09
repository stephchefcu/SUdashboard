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
// with per-type filters and a panel listing the selected day's items.
export default function CalendarView() {
  const { events = [], meetings = [], projects = [] } = useData();
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ event: true, meeting: true, deadline: true });
  const [selectedDate, setSelectedDate] = useState(new Date());

  const allItems = useMemo(() => {
    const out = [];
    events.forEach((e) => {
      if (e?.date) out.push({ id: e.id, type: 'event', title: e.title, date: e.date, time: e.time, category: e.category, location: e.location, to: '/app/events' });
    });
    meetings.forEach((m) => {
      if (m?.date) out.push({ id: m.id, type: 'meeting', title: m.title, date: m.date, time: m.startTime, category: 'meeting', location: m.location, to: '/app/meetings' });
    });
    projects.forEach((p) => {
      if (p?.dueDate) out.push({ id: p.id, type: 'deadline', title: p.title, date: p.dueDate, category: 'deadline', to: `/app/projects/${p.id}` });
    });
    return out;
  }, [events, meetings, projects]);

  const visibleItems = useMemo(() => allItems.filter((i) => filters[i.type]), [allItems, filters]);

  const dayItems = useMemo(
    () => visibleItems
      .filter((i) => { const d = new Date(i.date); return !isNaN(d) && sameDay(d, selectedDate); })
      .sort((a, b) => (a.time || '').localeCompare(b.time || '')),
    [visibleItems, selectedDate]
  );

  const toggle = (t) => setFilters((f) => ({ ...f, [t]: !f[t] }));

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <div className="page-header" style={{ marginBottom: 'var(--space-lg)' }}>
        <h1>Calendar</h1>
        <p>Events, meetings and project deadlines in one place.</p>
      </div>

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
                display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '7px 14px', borderRadius: '999px',
                border: `1.5px solid ${on ? meta.color : 'var(--border-subtle)'}`,
                background: on ? `${meta.color}14` : 'transparent',
                color: on ? meta.color : 'var(--text-muted)', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer',
              }}
            >
              <span style={{ width: '9px', height: '9px', borderRadius: '50%', background: meta.color, opacity: on ? 1 : 0.4 }} />
              {meta.label}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 'var(--space-lg)', alignItems: 'start' }}>
        <Calendar events={visibleItems} onDateClick={setSelectedDate} selectedDate={selectedDate} />

        {/* Selected-day panel */}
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
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '12px 0' }}>Nothing scheduled for this day.</div>
          )}
        </div>
      </div>
    </div>
  );
}
