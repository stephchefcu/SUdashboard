import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LuUsers, LuMap, LuUserPlus } from 'react-icons/lu';
import { Card, SectionTitle, Badge, Avatar } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { ROLE_LABEL, roleIn, isDeptHead, isDeputy } from '../../utils/regions';
import { setMemberDepartment, updateDeptTools, updateRegion } from '../../firebase/regions';

const ORDER = ['head', 'deputy', 'manager', 'regionHead', 'member'];

/**
 * Your department → Team: who is who. The head names deputies; the head and
 * admins add people to the department (or take them out); leads pick each
 * region's manager and head.
 */
export default function TeamTab({ ctx }) {
  const { dept, regions, people, allMembers, words, isAdmin, lead, me, byId } = ctx;
  const navigate = useNavigate();
  const { notify, confirm } = useNotify();
  const [adding, setAdding] = useState('');
  const [busy, setBusy] = useState(false);
  const headHere = isDeptHead(dept, me);
  const canMove = isAdmin || headHere;
  const canDeputies = isAdmin || headHere;

  const rows = useMemo(() => people.map((m) => {
    const role = roleIn(dept, regions, m);
    const ids = [m.id, m.uid].filter(Boolean);
    const managing = regions.filter((r) => ids.includes(r.managerId)).map((r) => r.name);
    const heading = regions.filter((r) => ids.includes(r.headId)).map((r) => r.name);
    return { m, role, managing, heading };
  }).sort((a, b) => (ORDER.indexOf(a.role) - ORDER.indexOf(b.role)) || String(a.m.name).localeCompare(String(b.m.name))), [people, dept, regions]);

  const outsiders = useMemo(() => allMembers
    .filter((m) => m && m.name && String(m.status || '').toLowerCase() !== 'archived' && m.department !== dept.name)
    .sort((a, b) => String(a.name).localeCompare(String(b.name))), [allMembers, dept.name]);

  const move = async (m, to) => {
    setBusy(true);
    try {
      const res = await setMemberDepartment(m.id, to);
      const cleared = Array.isArray(res?.cleared) && res.cleared.length ? ` They no longer run ${res.cleared.join(', ')}.` : '';
      notify(to ? `${m.name} is now in ${dept.name}.` : `${m.name} is no longer in ${dept.name}.${cleared}`, 'success');
      return true;
    } catch (err) {
      notify(err?.message || 'Could not change their department.', 'error');
      return false;
    } finally { setBusy(false); }
  };
  const add = async () => {
    const m = outsiders.find((x) => x.id === adding);
    if (!m) return;
    if (m.department && !await confirm({ title: `Move ${m.name} to ${dept.name}?`, message: `They're in ${m.department} now. A member belongs to one department.`, confirmText: 'Move' })) return;
    if (await move(m, dept.name)) setAdding('');
  };
  const remove = async (m) => {
    if (!await confirm({ title: `Take ${m.name} out of ${dept.name}?`, message: `They'll have no department and won't see "Your department" any more.`, confirmText: 'Take out', tone: 'danger' })) return;
    await move(m, '');
  };
  const toggleDeputy = async (m) => {
    const key = m.uid || m.id; // the rules compare deputies with the signed-in account (uid)
    const cur = Array.isArray(dept.deputyIds) ? dept.deputyIds : [];
    const on = isDeputy(dept, m);
    const next = on ? cur.filter((x) => x !== m.id && x !== m.uid) : [...cur, key];
    try {
      await updateDeptTools(dept.id, { deputyIds: next });
      notify(on ? `${m.name} is no longer a deputy.` : `${m.name} is now a deputy.`, 'success');
    } catch (err) {
      notify(err?.message || 'Could not save.', 'error');
    }
  };
  const setPerson = async (r, field, id) => {
    try {
      await updateRegion(r.id, { [field]: id || null });
      notify('Saved.', 'success');
    } catch (err) {
      notify(err?.message || 'Could not save.', 'error');
    }
  };

  return (
    <div className="region-stack">
      <div className="region-grid">
        <Card>
          <SectionTitle icon={LuUsers} count={people.length}>People in {dept.name}</SectionTitle>
          {rows.length === 0 && <div className="ui-empty">Nobody yet.</div>}
          {rows.map(({ m, role, managing, heading }) => (
            <div key={m.id} className="ui-row">
              <Avatar member={m} size={36} />
              <button type="button" className="ui-row-main" onClick={() => navigate(`/app/team/${m.id}`)}>
                <span className="ui-row-title">{m.name}</span>
                <span className="ui-row-sub">{[ROLE_LABEL[role], managing.length ? managing.join(', ') : null, heading.length ? `head of ${heading.join(', ')}` : null].filter(Boolean).join(' · ')}</span>
              </button>
              {canDeputies && role !== 'head' && (
                <button type="button" className={`ui-pill-btn${isDeputy(dept, m) ? ' is-primary' : ''}`} aria-pressed={isDeputy(dept, m)} onClick={() => toggleDeputy(m)}>
                  Deputy
                </button>
              )}
              {canMove && role !== 'head' && (
                <button type="button" className="ui-pill-btn" onClick={() => remove(m)} disabled={busy} aria-label={`Take out ${m.name}`}>Take out</button>
              )}
            </div>
          ))}
        </Card>

        <Card variant="quiet">
          <SectionTitle icon={LuUserPlus}>Who sees "Your department"</SectionTitle>
          <p className="ui-muted" style={{ marginTop: 0 }}>Everyone in {dept.name}, and SU admins. Members can't change their own department: {canMove ? 'you can add people here.' : `the head or an SU admin adds people.`}</p>
          {canMove && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="form-select" style={{ flex: '1 1 200px' }} value={adding} onChange={(e) => setAdding(e.target.value)} aria-label={`Add someone to ${dept.name}`}>
                <option value="">Choose a member…</option>
                {outsiders.map((m) => <option key={m.id} value={m.id}>{m.name}{m.department ? ` (${m.department})` : ''}</option>)}
              </select>
              <button type="button" className="btn-primary" onClick={add} disabled={!adding || busy}>Add</button>
            </div>
          )}
          <p className="ui-muted">The head names deputies. Deputies can do what the head does here, except change who is in the department.</p>
        </Card>
      </div>

      {regions.length > 0 && (
        <Card>
          <SectionTitle icon={LuMap} count={regions.length}>Who looks after each {words.one}</SectionTitle>
          {regions.map((r) => (
            <div key={r.id} className="ui-row" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="ui-row-main" style={{ flex: '1 1 140px' }} onClick={() => navigate(`${ctx.base}/${encodeURIComponent(r.id)}`)}>
                <span className="ui-row-title">{r.name}</span>
                {!lead && <span className="ui-row-sub">{byId.get(r.managerId)?.name || 'No manager'} · {byId.get(r.headId)?.name || 'no head'}</span>}
              </button>
              {lead ? (
                <>
                  <select className="form-select" style={{ flex: '1 1 160px', maxWidth: 240 }} value={r.managerId || ''} onChange={(e) => setPerson(r, 'managerId', e.target.value)} aria-label={`${r.name}: regional manager`}>
                    <option value="">No manager</option>
                    {people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <select className="form-select" style={{ flex: '1 1 160px', maxWidth: 240 }} value={r.headId || ''} onChange={(e) => setPerson(r, 'headId', e.target.value)} aria-label={`${r.name}: head of region`}>
                    <option value="">No head</option>
                    {people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </>
              ) : (!r.headId ? <Badge tone="warning">No head</Badge> : null)}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
