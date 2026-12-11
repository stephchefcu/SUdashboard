import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { LuBriefcase } from 'react-icons/lu';
import { db } from '../../firebase/config';
import { usePeople, useActions } from '../../context/DataContext';
import { useNotify } from '../../context/NotificationContext';
import { CardHeader, Field } from '../ui';
import Modal from '../Modal';
import NameList from './NameList';
import { generateId } from '../../utils/helpers';
import { membersWith, relabel, plural, usageLabel, sameName } from '../../utils/settingsLists';

const isActive = (m) => m && m.name && (m.status || '') !== 'archived';
const isPending = (a) => a && (a.status || 'pending') === 'pending';

/**
 * Settings → Departments: the sign-up form's departments (DataContext keeps
 * settings/registration in step) and who heads each one (departments.headId —
 * they set up the department's Telegram group).
 * A member's department is stored by name, so renaming one moves its members
 * (and pending applications) with it, and removing one first asks where its
 * members go. Removal can be undone: the department comes back with its id and
 * head, and the members who were moved go back.
 */
export default function DepartmentsCard() {
  const { departments = [], members = [], applications = [] } = usePeople();
  const { saveDepartment, deleteDepartment, batchUpdateMembers, saveApplication } = useActions();
  const { notify, undoable } = useNotify();
  const [removing, setRemoving] = useState(null);
  const latest = useRef({ members, departments });
  useEffect(() => { latest.current = { members, departments }; }, [members, departments]);

  const activeMembers = useMemo(() => members.filter(isActive)
    .sort((a, b) => String(a.name).localeCompare(String(b.name))), [members]);
  // The department's own people first in the head picker.
  const headChoices = (deptName) => [
    ...activeMembers.filter((m) => sameName(m.department, deptName)),
    ...activeMembers.filter((m) => !sameName(m.department, deptName)),
  ];

  const add = async (name) => {
    const ok = await saveDepartment({ id: generateId('dept'), name });
    if (ok) notify(`${name} added.`, 'success');
    return ok;
  };

  const rename = async (item, name) => {
    const d = item.dept;
    if (!(await saveDepartment({ ...d, name }))) return false;
    const moved = relabel(members, 'department', d.name, name);
    if (moved.length > 0 && !(await batchUpdateMembers(moved))) return;
    // A pending application for the old name would otherwise be approved into
    // the first department on the list.
    for (const a of applications.filter((x) => isPending(x) && sameName(x.department, d.name))) {
      await saveApplication({ ...a, department: name }); // eslint-disable-line no-await-in-loop
    }
    notify(moved.length ? `Renamed to ${name} — ${plural(moved.length, 'member')} moved with it.` : `Renamed to ${name}.`, 'success');
  };

  const setHead = async (d, headId) => {
    const head = members.find((m) => m.id === headId);
    if (await saveDepartment({ ...d, headId: headId || null })) {
      notify(head ? `${head.name} now heads ${d.name}.` : `${d.name} has no head now.`, 'success');
    }
  };

  const remove = async (d, moveTo) => {
    setRemoving(null);
    const moved = relabel(members, 'department', d.name, moveTo);
    if (moved.length > 0 && !(await batchUpdateMembers(moved))) return;
    if (!(await deleteDepartment(d))) return;
    undoable.done(`${d.name} removed${moved.length ? ` — ${plural(moved.length, 'member')} moved to ${moveTo || 'no department'}` : ''}.`, async () => {
      const now = latest.current;
      if (!now.departments.some((x) => x.id === d.id || sameName(x.name, d.name))) await saveDepartment(d);
      const ids = new Set(moved.map((m) => m.id));
      const back = now.members.filter((m) => ids.has(m.id) && (m.department || '') === moveTo)
        .map((m) => ({ ...m, department: d.name }));
      if (back.length > 0) await batchUpdateMembers(back);
    });
  };

  const items = departments.filter((d) => d && d.name).map((d) => {
    const count = membersWith(members, 'department', d.name).length;
    return {
      key: d.id || d.name,
      name: d.name,
      dept: d,
      sub: usageLabel(count, 'member', 'No members yet'),
      extra: d.id ? (
        <select
          className="form-select"
          aria-label={`Head of ${d.name}`}
          value={d.headId || ''}
          onChange={(e) => setHead(d, e.target.value)}
          style={{ margin: 0, width: 'auto', flex: '0 1 190px', minWidth: 0, fontSize: '0.82rem', padding: '6px 28px 6px 10px' }}
        >
          <option value="">No head</option>
          {headChoices(d.name).map((m) => <option key={m.id} value={m.id}>{m.name}{m.department && !sameName(m.department, d.name) ? ` · ${m.department}` : ''}</option>)}
        </select>
      ) : null,
    };
  });

  return (
    <div className="ui-card ui-card-lg" style={{ display: 'flex', flexDirection: 'column' }}>
      <CardHeader icon={LuBriefcase} subtitle="The sign-up form’s departments, and who heads each one">Departments</CardHeader>
      <NameList noun="department" placeholder="Add department (e.g. Tech)…" items={items}
        onAdd={add} onRename={rename} onRemove={(item) => setRemoving(item.dept)}
        empty="No departments yet — the sign-up form has nothing to choose." />
      {removing && (
        <RemoveDepartmentDialog dept={removing} departments={departments} members={members}
          onCancel={() => setRemoving(null)} onRemove={remove} />
      )}
    </div>
  );
}

/** "Remove IT?" — who is in it, where they go, and what else it touches. */
function RemoveDepartmentDialog({ dept, departments, members, onCancel, onRemove }) {
  const people = membersWith(members, 'department', dept.name);
  const others = departments.filter((d) => d && d.name && d.id !== dept.id && !sameName(d.name, dept.name));
  const [moveTo, setMoveTo] = useState('');
  const head = dept.headId ? members.find((m) => m.id === dept.headId || m.uid === dept.headId) : null;
  // Its Telegram group(s) stop getting posts: say so. (tgGroupInfo is readable
  // by approved members; no chat ids in it.)
  const [groups, setGroups] = useState(0);
  useEffect(() => {
    if (!db || !dept.id) return;
    let live = true;
    getDocs(query(collection(db, 'tgGroupInfo'), where('deptId', '==', dept.id)))
      .then((snap) => { if (live) setGroups(snap.size); })
      .catch(() => {});
    return () => { live = false; };
  }, [dept.id]);

  return (
    <Modal isOpen onClose={onCancel} title={`Remove ${dept.name}?`}
      subtitle={people.length ? `${plural(people.length, 'member')} ${people.length === 1 ? 'is' : 'are'} in it.` : 'Nobody is in it.'}>
      <div className="ui-form">
        {people.length > 0 && (
          <Field label="Move its members to" hint={moveTo ? undefined : 'Without a department they drop off department pages and staffing counts until someone gives them one.'}>
            <select className="form-select" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">No department</option>
              {others.map((d) => <option key={d.id || d.name} value={d.name}>{d.name}</option>)}
            </select>
          </Field>
        )}
        {(head || groups > 0) && (
          <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            {head && <li>{head.name} stops being a department head.</li>}
            {groups > 0 && <li>Its Telegram group stops getting the department’s posts.</li>}
          </ul>
        )}
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)' }}>New sign-ups won’t be able to choose it. You can undo this for a few seconds.</p>
        <div className="ui-form-actions">
          <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn-danger" onClick={() => onRemove(dept, moveTo)}>
            {people.length && moveTo ? `Move ${plural(people.length, 'member')} and remove` : 'Remove department'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
