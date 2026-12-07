import { useState, useMemo } from 'react';
import { useSession, usePeople } from '../../context/DataContext';
import { buildTree, descendantsOf } from '../../utils/orgChart';
import { Field, Avatar } from '../ui';

/**
 * "Reports To" in the profile edit form. Admin-only to change: it decides who
 * approves this member's proposals, so members can't pick their own manager
 * (mirrors the firestore.rules block); members see it read-only.
 *
 * @param {{ member: Object, value: string|null, onChange: (id: string|null) => void }} props
 */
export default function ManagerPicker({ member, value, onChange }) {
  const { currentUser } = useSession();
  const { members = [], activeMembers = [] } = usePeople();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  // Candidates: active members only (an archived one can't approve anything),
  // never the member themselves or anyone below them — either would make a
  // reporting loop that breaks the org chart and routes their proposals back
  // down to their own reports. Same guard as Team's form.
  const candidates = useMemo(() => {
    const excluded = descendantsOf(buildTree(members).childrenOf, member.id);
    excluded.add(member.id);
    return activeMembers.filter((m) => !excluded.has(m.id));
  }, [activeMembers, members, member.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter((m) =>
      (m.name && m.name.toLowerCase().includes(q)) ||
      (m.role && m.role.toLowerCase().includes(q)) ||
      (m.department && m.department.toLowerCase().includes(q))
    );
  }, [candidates, search]);

  // The current manager as stored — shown even if they've since been archived,
  // so an admin can see it and pick someone else.
  const selected = useMemo(() => (value ? members.find((m) => m.id === value) || null : null), [members, value]);

  const pick = (id) => { onChange(id); setOpen(false); setSearch(''); };

  const isMine = member.id === currentUser?.id;
  return (
    <Field label="Reports to" hint={!currentUser?.isAdmin ? 'Set by an administrator.' : isMine ? 'Your manager approves your proposals.' : 'Their manager approves their proposals.'}>
      {!currentUser?.isAdmin || selected ? (
        <div className="ui-list-item">
          <span style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            {selected && <Avatar member={selected} size={32} />}
            <span className="ui-row-main">
              <span className="ui-row-title">{selected ? selected.name : 'Nobody — reports to the board'}</span>
              {selected && <span className="ui-row-sub">{selected.role || 'Member'} · {selected.department || 'General'}</span>}
            </span>
          </span>
          {currentUser?.isAdmin && selected && <button type="button" className="ui-link" onClick={() => onChange(null)}>Change</button>}
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          <input type="text" placeholder="Search by name, role or department (leave blank for none)" value={search}
            onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 250)}
            className="form-input" />
          {open && (
            <div className="ui-dropdown">
              <button type="button" className="ui-dropdown-item" onClick={() => pick(null)}>
                <span className="ui-row-main"><span className="ui-row-title">Nobody — reports to the board</span></span>
              </button>
              {filtered.map((m) => (
                <button type="button" key={m.id} className="ui-dropdown-item" onClick={() => pick(m.id)}>
                  <Avatar member={m} size={28} />
                  <span className="ui-row-main">
                    <span className="ui-row-title">{m.name}</span>
                    <span className="ui-row-sub">{m.role || 'Member'} · {m.department || 'General'}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}
