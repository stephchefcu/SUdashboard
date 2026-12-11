import { useMemo, useState } from 'react';
import { LuFileText, LuArchive, LuArrowRightLeft } from 'react-icons/lu';
import { useSession, usePeople, useWork, useActions, useHistory } from '../context/DataContext';
import { useNotify } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import { StatTile, LoadingPast, Breadcrumb } from '../components/ui';
import { termSummary, archivePlan, rolePassPlan } from '../utils/handover';

// Settings → End of term (admins). Three steps, each showing exactly what it
// will do before doing it:
//  1. A printable summary of the term.
//  2. Archive finished work (done projects, past events, past meetings) —
//     silently, so nobody gets a Telegram message per item.
//  3. Pass on a role: the new person takes the role title (and place in the
//     org chart), the old one's reports move to them. Admin rights are
//     separate custom claims: granted with "Make admin", and there is
//     deliberately no in-app demote (see CLAUDE.md, offboarding).

const card = { marginBottom: '20px' };
const h = { margin: '0 0 4px' };
const sub = { margin: '0 0 14px', fontSize: '0.84rem', color: 'var(--text-secondary)' };
const ymd = (d) => d.toISOString().slice(0, 10);

export default function TermHandover() {
  const { isOwner } = useSession();
  const { members = [] } = usePeople();
  const { projects = [], events = [], meetings = [], kudos = [] } = useWork();
  const { saveProject, saveEvent, saveMeeting, batchUpdateMembers, promoteToAdmin } = useActions();
  const { notify, confirm } = useNotify();
  const historyReady = useHistory();

  // ----- 1. Summary -----
  const [from, setFrom] = useState(() => ymd(new Date(Date.now() - 182 * 864e5)));
  const [to, setTo] = useState(() => ymd(new Date()));
  const s = useMemo(() => termSummary({ projects, events, meetings, members, kudos, from, to }), [projects, events, meetings, members, kudos, from, to]);

  // ----- 2. Archive -----
  const today = ymd(new Date());
  const plan = useMemo(() => archivePlan({ projects, events, meetings, today }), [projects, events, meetings, today]);
  const [archiving, setArchiving] = useState(false);
  const runArchive = async () => {
    const counts = ['projects', 'events', 'meetings'].map((c) => [c, plan.filter((x) => x.col === c).length]);
    const ok = await confirm({
      title: `Archive ${plan.length} finished item${plan.length === 1 ? '' : 's'}?`,
      message: `${counts.map(([c, n]) => `${n} ${c}`).join(', ')}. They stay in the archive views and can be reopened. No Telegram messages are sent.`,
      confirmText: 'Archive',
    });
    if (!ok) return;
    setArchiving(true);
    const save = { projects: saveProject, events: saveEvent, meetings: saveMeeting };
    try {
      for (const { col, item, status } of plan) await save[col]({ ...item, status }, { silent: true }); // eslint-disable-line no-await-in-loop
      notify(`Archived ${plan.length} item${plan.length === 1 ? '' : 's'}.`, 'success');
    } catch (err) {
      console.error(err);
      notify('Some items could not be archived. Try again.', 'error');
    } finally {
      setArchiving(false);
    }
  };

  // ----- 3. Pass on a role -----
  const activeMembers = useMemo(() => members.filter((m) => m && (m.status || '') !== 'archived')
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))), [members]);
  const [outId, setOutId] = useState('');
  const [inId, setInId] = useState('');
  const [takePlace, setTakePlace] = useState(true);
  const [stepDown, setStepDown] = useState(true);
  const outgoing = activeMembers.find((m) => m.id === outId);
  const incoming = activeMembers.find((m) => m.id === inId);
  const rolePlan = useMemo(() => (outgoing && incoming
    ? rolePassPlan(members, outgoing, incoming, { takePlace, newOutgoingRole: stepDown ? 'Member' : '' }) : []),
  [members, outgoing, incoming, takePlace, stepDown]);
  const movedReports = rolePlan.filter((m) => m.id !== incoming?.id && m.id !== outgoing?.id);
  const [passing, setPassing] = useState(false);
  const runPass = async () => {
    const ok = await confirm({
      title: `Pass “${outgoing.role || 'their role'}” to ${incoming.name}?`,
      message: `${incoming.name} becomes ${outgoing.role || 'their role'}${takePlace ? ' and takes their place in the org chart' : ''}; ${movedReports.length} person${movedReports.length === 1 ? '' : 's'} will report to ${incoming.name}${stepDown ? `; ${outgoing.name} becomes a Member` : ''}.`,
      confirmText: 'Pass on the role',
    });
    if (!ok) return;
    setPassing(true);
    try {
      await batchUpdateMembers(rolePlan);
      notify(`Done — ${incoming.name} is now ${outgoing.role || 'in the role'}.`, 'success');
      setOutId(''); setInId('');
    } catch (err) {
      console.error(err);
      notify('Could not update the members. Nothing was changed.', 'error');
    } finally {
      setPassing(false);
    }
  };

  const header = (
    <>
      <div className="no-print"><Breadcrumb items={[{ to: '/app/settings?tab=term', label: 'Settings' }]} current="End of term" /></div>
      <PageHeader title="End of term" subtitle="Summarise the term, tidy up finished work, and hand roles to the new board." />
    </>
  );
  // The summary and "archive finished work" cover the whole term (and older
  // leftovers), so they wait for the full history.
  if (!historyReady) return <div>{header}<LoadingPast>Loading the term…</LoadingPast></div>;

  return (
    <div style={{ animation: 'fadeIn 0.3s ease' }}>
      {header}

      {/* 1. Summary */}
      <div style={card} className="ui-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
          <div>
            <h3 style={h} className="ui-section-title"><LuFileText aria-hidden="true" /> 1. Term summary</h3>
            <p style={sub}>What the union did between these dates. Print it or save it as a PDF for the handover.</p>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <input type="date" className="form-input" value={from} onChange={(e) => setFrom(e.target.value)} style={{ margin: 0 }} aria-label="From" />
            <span style={{ color: 'var(--text-muted)' }}>to</span>
            <input type="date" className="form-input" value={to} onChange={(e) => setTo(e.target.value)} style={{ margin: 0 }} aria-label="To" />
            <button type="button" className="btn-primary" onClick={() => window.print()}>Print / save PDF</button>
          </div>
        </div>
        <div className="ui-stat-grid" style={{ marginBottom: '16px' }}>
          <StatTile label="Members" value={s.totals.members} />
          <StatTile label="Joined this term" value={s.totals.joined} />
          <StatTile label="Projects completed" value={s.totals.projects} />
          <StatTile label="Events held" value={s.totals.events} />
          <StatTile label="Meetings held" value={s.totals.meetings} />
          <StatTile label="Thanks given" value={s.totals.thanks} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '16px', fontSize: '0.85rem', color: 'var(--text-primary)' }}>
          <div>
            <div style={{ fontWeight: 700, marginBottom: '6px' }}>Projects completed</div>
            {s.completedProjects.length ? <ul style={{ margin: 0, paddingLeft: '18px' }}>{s.completedProjects.map((p) => <li key={p.id}>{p.title}</li>)}</ul> : <span style={{ color: 'var(--text-muted)' }}>None</span>}
          </div>
          <div>
            <div style={{ fontWeight: 700, marginBottom: '6px' }}>Events held</div>
            {s.heldEvents.length ? <ul style={{ margin: 0, paddingLeft: '18px' }}>{s.heldEvents.map((e) => <li key={e.id}>{e.title}{e.date ? ` — ${e.date}` : ''}{Array.isArray(e.going) && e.going.length ? ` (${e.going.length} going)` : ''}</li>)}</ul> : <span style={{ color: 'var(--text-muted)' }}>None</span>}
          </div>
          <div>
            <div style={{ fontWeight: 700, marginBottom: '6px' }}>🙏 Most thanked</div>
            {s.mostThanked.length ? <ol style={{ margin: 0, paddingLeft: '18px' }}>{s.mostThanked.map(({ member, count }) => <li key={member.id}>{member.name} — {count}</li>)}</ol> : <span style={{ color: 'var(--text-muted)' }}>No thanks this term</span>}
          </div>
        </div>
      </div>

      {/* 2. Archive */}
      <div style={card} className="ui-card no-print">
        <h3 style={h} className="ui-section-title"><LuArchive aria-hidden="true" /> 2. Archive finished work</h3>
        <p style={sub}>Moves done projects and past events to the archive, and marks past meetings completed, so the new board starts with a clean board. Nothing is deleted.</p>
        {plan.length === 0 ? <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Nothing to archive — everything finished is already archived.</div> : (
          <>
            <ul style={{ margin: '0 0 12px', paddingLeft: '18px', fontSize: '0.85rem', color: 'var(--text-primary)', maxHeight: '180px', overflowY: 'auto' }}>
              {plan.map(({ col, item, status }) => (
                <li key={`${col}-${item.id}`}>{item.title || 'Untitled'} <span style={{ color: 'var(--text-muted)' }}>({col.slice(0, -1)} → {status})</span></li>
              ))}
            </ul>
            <button type="button" className="btn-primary" disabled={archiving} onClick={runArchive}>
              {archiving ? 'Archiving…' : `Archive ${plan.length} item${plan.length === 1 ? '' : 's'}`}
            </button>
          </>
        )}
      </div>

      {/* 3. Pass on a role */}
      <div style={card} className="ui-card no-print">
        <h3 style={h} className="ui-section-title"><LuArrowRightLeft aria-hidden="true" /> 3. Pass on a role</h3>
        <p style={sub}>The new person takes the role title (and place in the org chart); the people who reported to the old one now report to them. Repeat for each role.</p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
          <select className="form-select" value={outId} onChange={(e) => setOutId(e.target.value)} style={{ margin: 0, flex: '1 1 220px' }} aria-label="Outgoing">
            <option value="">From (outgoing)…</option>
            {activeMembers.filter((m) => m.role && m.role !== 'Member').map((m) => <option key={m.id} value={m.id}>{m.name} — {m.role}</option>)}
          </select>
          <span style={{ color: 'var(--text-muted)' }}>→</span>
          <select className="form-select" value={inId} onChange={(e) => setInId(e.target.value)} style={{ margin: 0, flex: '1 1 220px' }} aria-label="Incoming">
            <option value="">To (incoming)…</option>
            {activeMembers.filter((m) => m.id !== outId).map((m) => <option key={m.id} value={m.id}>{m.name}{m.department ? ` (${m.department})` : ''}</option>)}
          </select>
        </div>
        <label style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: '4px' }}>
          <input type="checkbox" checked={takePlace} onChange={(e) => setTakePlace(e.target.checked)} /> Also take their place in the org chart (same manager)
        </label>
        <label style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: '12px' }}>
          <input type="checkbox" checked={stepDown} onChange={(e) => setStepDown(e.target.checked)} /> Make the outgoing person a Member
        </label>
        {outgoing && incoming && (
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '10px 12px', marginBottom: '12px' }}>
            <div><strong>{incoming.name}</strong> → {outgoing.role || 'role'}</div>
            {movedReports.length > 0 && <div>{movedReports.map((m) => m.name).join(', ')} → report to {incoming.name}</div>}
            {stepDown && <div><strong>{outgoing.name}</strong> → Member</div>}
            {isOwner && outgoing.isAdmin && !incoming.isAdmin && (
              <div style={{ marginTop: '8px' }}>
                {outgoing.name} is an admin. Admin rights don&apos;t move with the role:{' '}
                <button type="button" className="btn-manage-depts" style={{ padding: '3px 10px' }}
                  onClick={async () => { if (await confirm({ title: `Make ${incoming.name} an admin?`, message: 'They get full admin access.', confirmText: 'Make admin' })) promoteToAdmin(incoming); }}>
                  Make {incoming.name} an admin
                </button>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  To remove {outgoing.name}&apos;s admin rights: Settings → Admins → Remove.
                </div>
              </div>
            )}
          </div>
        )}
        <button type="button" className="btn-primary" disabled={!outgoing || !incoming || passing || rolePlan.length === 0} onClick={runPass}>
          {passing ? 'Saving…' : 'Pass on the role'}
        </button>
      </div>
    </div>
  );
}
