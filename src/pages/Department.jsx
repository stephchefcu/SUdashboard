import { useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSession, usePeople, useWork } from '../context/DataContext';
import PageHeader from '../components/PageHeader';
import KudosList from '../components/KudosList';
import DepartmentGroups from '../components/DepartmentGroups';
import { RequestButton } from '../components/Requests';
import { birthdayOn } from '../utils/birthdays';
import { formatDate } from '../utils/helpers';
import { LuUsers, LuKanban, LuCalendarDays, LuHeartHandshake } from 'react-icons/lu';
import { Card, SectionTitle, Avatar, Badge, Breadcrumb } from '../components/ui';
import { hasTools } from '../utils/regions';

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
  const { currentUser } = useSession();
  const { members = [], departments = [] } = usePeople();
  const { projects = [], events = [], kudos = [] } = useWork();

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
        <Breadcrumb items={[{ label: 'Team', to: '/app/team' }]} current={name} />
        <PageHeader title="Department not found" subtitle={`There's no department called “${name}”.`} />
      </div>
    );
  }

  const dept = departments.find((d) => d?.name === name);
  const description = dept?.description;
  const mine = currentUser?.department === name;
  // The head (departments.headId, chosen by admins) and admins manage the department's Telegram group.
  const isHead = !!dept?.headId && [currentUser?.id, currentUser?.uid].includes(dept.headId);
  const canManageGroup = !!dept?.id && (isHead || currentUser?.isAdmin === true);
  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      <Breadcrumb items={[{ label: 'Team', to: '/app/team' }]} current={/department$/i.test(name) ? name : `${name} department`} />
      <PageHeader
        title={/department$/i.test(name) ? name : `${name} department`}
        actions={dept && hasTools(dept) && (mine || currentUser?.isAdmin === true) ? (
          <button type="button" className="btn-secondary" onClick={() => navigate(`/app/your-department?dept=${encodeURIComponent(dept.id)}`)}>Open Your department</button>
        ) : null}
        subtitle={`${people.length} member${people.length === 1 ? '' : 's'} · ${running.length} running project${running.length === 1 ? '' : 's'}${mine ? ' · your department' : ''}${description && description !== 'Added via Settings' ? ` — ${description}` : ''}`}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 'var(--space-lg)', alignItems: 'start' }}>
        <Card>
          <SectionTitle icon={LuUsers} count={people.length}>People</SectionTitle>
          {people.length === 0 ? <div className="ui-empty">No members yet.</div> : people.map((m) => (
            <div key={m.id} className="ui-row">
              <Avatar member={m} size={36} />
              <button type="button" className="ui-row-main" onClick={() => navigate(`/app/team/${m.id}`)}>
                <span className="ui-row-title">{m.name}</span>
                <span className="ui-row-sub">{m.role || 'Member'}</span>
              </button>
              {dept?.headId && [m.id, m.uid].includes(dept.headId) && <Badge tone="info">Head</Badge>}
              {dept?.headId && [m.id, m.uid].includes(dept.headId) && <RequestButton member={m} className="ui-pill-btn is-compact">Ask the head</RequestButton>}
              {birthdayOn(m, Date.now()) && <Badge tone="accent">🎂 Birthday</Badge>}
            </div>
          ))}
        </Card>

        <div className="ui-stack">
          <Card>
            <SectionTitle icon={LuKanban} count={running.length}>Running projects</SectionTitle>
            {running.length === 0 ? <div className="ui-empty">Nothing running right now.</div> : running.map((p) => (
              <div key={p.id} className="ui-row">
                <button type="button" className="ui-row-main" onClick={() => navigate(`/app/projects/${p.id}`)}>
                  <span className="ui-row-title">{p.title}</span>
                  <span style={{ display: 'block', height: '6px', background: 'var(--bg-tertiary)', borderRadius: 'var(--radius-full)', margin: '6px 0 4px', overflow: 'hidden' }}>
                    <span style={{ display: 'block', width: `${Math.min(100, p.progress || 0)}%`, height: '100%', background: 'var(--accent-start)' }} />
                  </span>
                  <span className="ui-row-sub">{p.progress || 0}% done{p.dueDate ? ` · due ${formatDate(p.dueDate)}` : ''}</span>
                </button>
                <Badge status={p.status || 'todo'} />
              </div>
            ))}
          </Card>

          <Card>
            <SectionTitle icon={LuCalendarDays} count={upcoming.length}>Upcoming events</SectionTitle>
            {upcoming.length === 0 ? <div className="ui-empty">No upcoming events.</div> : upcoming.map((e) => (
              <div key={e.id} className="ui-row">
                <button type="button" className="ui-row-main" onClick={() => navigate(`/app/events?open=${e.id}`)}>
                  <span className="ui-row-title">{e.title}</span>
                  <span className="ui-row-sub">{e.date ? formatDate(e.date) : 'Date TBC'}{e.time ? ` · ${e.time}` : ''}{Array.isArray(e.going) && e.going.length ? ` · ${e.going.length} going` : ''}</span>
                </button>
              </div>
            ))}
          </Card>
        </div>

        <Card>
          <SectionTitle icon={LuHeartHandshake}>Recent thanks</SectionTitle>
          <KudosList items={thanks} members={members} max={10} showRecipient empty="No thanks yet." />
        </Card>

        {canManageGroup && <DepartmentGroups deptId={dept.id} canManage />}
      </div>
    </div>
  );
}
