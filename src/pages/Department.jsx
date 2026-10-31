import { useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useData } from '../context/DataContext';
import PageHeader from '../components/PageHeader';
import KudosList from '../components/KudosList';
import { getInitials } from '../utils/helpers';
import { birthdayOn } from '../utils/birthdays';

const card = { background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '18px' };
const title = { fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '12px' };
const muted = { fontSize: '0.85rem', color: 'var(--text-muted)' };

/**
 * A department's own page: its people, the projects and events they're
 * running, and the thanks they've received lately. Members link to
 * departments by name (member.department), so the URL carries the name.
 * Former (archived) members are left out, like everywhere else.
 */
export default function Department() {
  const { name: rawName } = useParams();
  const name = decodeURIComponent(rawName || '');
  const navigate = useNavigate();
  const { members = [], departments = [], projects = [], events = [], kudos = [], currentUser } = useData();

  const people = useMemo(() => members
    .filter((m) => m && m.department === name && (m.status || '') !== 'archived')
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))), [members, name]);
  const ids = useMemo(() => new Set(people.map((m) => m.id)), [people]);
  const involves = (item) => [item.createdBy, item.organizer, item.proposedBy, ...(Array.isArray(item.assignedMembers) ? item.assignedMembers : [])]
    .some((x) => ids.has(x));

  const running = useMemo(() => projects
    .filter((p) => p && ['todo', 'in-progress'].includes(String(p.status || '').toLowerCase()) && involves(p))
    .sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [projects, ids]);
  const today = new Date().toLocaleDateString('en-CA');
  const upcoming = useMemo(() => events
    .filter((e) => e && !['proposed', 'denied', 'cancelled', 'archived', 'completed'].includes(String(e.status || 'upcoming').toLowerCase())
      && (!e.date || e.date >= today) && involves(e))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).slice(0, 8),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [events, ids, today]);
  const thanks = useMemo(() => kudos.filter((k) => ids.has(k.to)), [kudos, ids]);

  const known = departments.some((d) => d?.name === name) || people.length > 0;
  if (!known) {
    return (
      <div>
        <PageHeader title="Department not found" subtitle={`There's no department called “${name}”.`} />
        <Link to="/app/team" style={{ color: 'var(--accent-start)', fontWeight: 600 }}>← Back to Team</Link>
      </div>
    );
  }

  const description = departments.find((d) => d?.name === name)?.description;
  const mine = currentUser?.department === name;
  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <PageHeader
        title={/department$/i.test(name) ? name : `${name} department`}
        subtitle={`${people.length} member${people.length === 1 ? '' : 's'} · ${running.length} running project${running.length === 1 ? '' : 's'}${mine ? ' · your department' : ''}${description && description !== 'Added via Settings' ? ` — ${description}` : ''}`}
        actions={<Link to="/app/team" className="btn-secondary" style={{ textDecoration: 'none' }}>← All of Team</Link>}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 'var(--space-lg)' }}>
        <div style={card}>
          <div style={title}>People</div>
          {people.length === 0 ? <div style={muted}>No members yet.</div> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {people.map((m) => (
                <div key={m.id} onClick={() => navigate(`/app/team/${m.id}`)} className="hover-card-bg"
                  style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', padding: '6px 8px', borderRadius: '8px' }}>
                  <div style={{ width: '34px', height: '34px', borderRadius: '50%', background: 'var(--bg-tertiary)', color: 'var(--text-secondary)', fontSize: '0.74rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
                    {m.avatar ? <img src={m.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : getInitials(m.name || '?')}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {m.name}{birthdayOn(m, Date.now()) ? ' 🎂' : ''}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{m.role || 'Member'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-lg)' }}>
          <div style={card}>
            <div style={title}>Running projects</div>
            {running.length === 0 ? <div style={muted}>Nothing running right now.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {running.map((p) => (
                  <div key={p.id} onClick={() => navigate(`/app/projects/${p.id}`)} className="hover-card-bg" style={{ cursor: 'pointer', padding: '6px 8px', borderRadius: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</span>
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 650 }}>{p.progress || 0}%</span>
                    </div>
                    <div style={{ height: '6px', background: 'var(--bg-tertiary)', borderRadius: '999px', marginTop: '6px', overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, p.progress || 0)}%`, height: '100%', background: 'var(--accent-start)' }} />
                    </div>
                    {p.dueDate && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>Due {p.dueDate}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={card}>
            <div style={title}>Upcoming events</div>
            {upcoming.length === 0 ? <div style={muted}>No upcoming events.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {upcoming.map((e) => (
                  <div key={e.id} onClick={() => navigate(`/app/events?chat=${e.id}`)} className="hover-card-bg" style={{ cursor: 'pointer', padding: '6px 8px', borderRadius: '8px' }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)' }}>{e.title}</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {e.date || 'Date TBC'}{e.time ? ` · ${e.time}` : ''}{Array.isArray(e.going) && e.going.length ? ` · ${e.going.length} going` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div style={card}>
          <div style={title}>🙏 Recent thanks</div>
          <KudosList items={thanks} members={members} max={10} showRecipient empty="No thanks yet." />
        </div>
      </div>
    </div>
  );
}
