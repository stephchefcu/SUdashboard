import { useState, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuSearch, LuUser, LuKanban, LuCalendarDays, LuClock, LuMegaphone } from 'react-icons/lu';
import { useSession, usePeople, useWork, useHistory } from '../context/DataContext';

const TYPE_META = {
  member: { icon: <LuUser />, label: 'Member' },
  project: { icon: <LuKanban />, label: 'Project' },
  event: { icon: <LuCalendarDays />, label: 'Event' },
  meeting: { icon: <LuClock />, label: 'Meeting' },
  announcement: { icon: <LuMegaphone />, label: 'Announcement' },
};

// Global search across members, projects, events, meetings and announcements.
// Lives in the header; picking a result navigates to it.
export default function GlobalSearch() {
  const { currentUser } = useSession();
  const { members = [] } = usePeople();
  const { projects = [], events = [], meetings = [], announcements = [] } = useWork();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const blurTimer = useRef(null);
  // Search covers past items too: typing loads the history (once per session).
  useHistory(q.trim().length > 0);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return [];
    const hit = (s) => (s || '').toLowerCase().includes(term);
    const out = [];

    // Don't surface meetings/projects the user can't actually open — otherwise a
    // result leads to the "Access Denied" screen (projects) or a filtered-empty
    // list (meetings). Mirrors the visibility checks in ProjectDetail/Meetings.
    const uid = currentUser?.id;
    const isAdmin = currentUser?.isAdmin;
    const canSeeMeeting = (m) => isAdmin ||
      m.organizer === uid || m.proposedBy === uid ||
      m.proposedTo === uid || m.proposedTo === currentUser?.email || m.proposedTo === currentUser?.uid ||
      (Array.isArray(m.attendees) && m.attendees.includes(uid));
    const canSeeProject = (p) => isAdmin ||
      p.createdBy === uid || p.createdBy === currentUser?.email || p.createdBy === currentUser?.uid ||
      p.proposedBy === uid || p.proposedTo === uid ||
      (Array.isArray(p.assignedMembers) && p.assignedMembers.some((a) =>
        a === uid || a === currentUser?.uid || a === currentUser?.name || a === currentUser?.username || a === currentUser?.email));

    members.forEach((m) => {
      // Former (archived) members are reachable via Team → Archive, not search.
      if ((m?.status || '') === 'archived') return;
      if (m && (hit(m.name) || hit(m.role) || hit(m.department) || hit(m.email))) {
        out.push({ id: m.id, type: 'member', title: m.name, sub: [m.role, m.department].filter(Boolean).join(' · '), to: `/app/profile/${m.id}` });
      }
    });
    projects.forEach((p) => {
      if (p && (hit(p.title) || hit(p.description)) && canSeeProject(p)) {
        out.push({ id: p.id, type: 'project', title: p.title, sub: (p.status || '').replace('-', ' '), to: `/app/projects/${p.id}` });
      }
    });
    events.forEach((e) => {
      if (e && (hit(e.title) || hit(e.location) || hit(e.category))) {
        out.push({ id: e.id, type: 'event', title: e.title, sub: [e.date, e.location].filter(Boolean).join(' · '), to: '/app/events' });
      }
    });
    meetings.forEach((m) => {
      if (m && (hit(m.title) || hit(m.section) || hit(m.location)) && canSeeMeeting(m)) {
        out.push({ id: m.id, type: 'meeting', title: m.title, sub: [m.date, m.section].filter(Boolean).join(' · '), to: '/app/meetings' });
      }
    });
    announcements.forEach((a) => {
      if (a && (hit(a.title) || hit(a.content))) {
        out.push({ id: a.id, type: 'announcement', title: a.title, sub: a.date || '', to: '/app/announcements' });
      }
    });
    return out.slice(0, 8);
  }, [q, members, projects, events, meetings, announcements, currentUser]);

  const pick = (r) => {
    setQ('');
    setOpen(false);
    navigate(r.to);
  };

  return (
    <div style={{ position: 'relative', width: '100%', maxWidth: '340px' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <LuSearch style={{ position: 'absolute', left: '12px', color: 'var(--text-muted)', fontSize: '0.95rem', pointerEvents: 'none' }} />
        <input
          type="text"
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => { blurTimer.current = setTimeout(() => setOpen(false), 120); }}
          placeholder="Search members, projects, events…"
          aria-label="Global search"
          className="form-input"
          style={{ width: '100%', paddingLeft: '34px', margin: 0, fontSize: '0.85rem' }}
        />
      </div>

      {open && q.trim() && (
        <div style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-card)', boxShadow: '0 10px 30px rgba(0,0,0,0.12)', zIndex: 1000, overflow: 'hidden', maxHeight: '340px', overflowY: 'auto' }}>
          {results.length === 0 ? (
            <div style={{ padding: '14px 16px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>No matches for “{q.trim()}”.</div>
          ) : (
            results.map((r) => (
              <button
                key={`${r.type}-${r.id}`}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); pick(r); }}
                style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', textAlign: 'left', padding: '10px 14px', background: 'none', border: 'none', borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer' }}
                className="hover-card-bg"
              >
                <span style={{ color: 'var(--accent-start)', fontSize: '1rem', flexShrink: 0, display: 'flex' }}>{TYPE_META[r.type].icon}</span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title || 'Untitled'}</span>
                  {r.sub && <span style={{ display: 'block', fontSize: '0.72rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sub}</span>}
                </span>
                <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', flexShrink: 0 }}>{TYPE_META[r.type].label}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
