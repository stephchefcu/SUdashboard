import { useState, useMemo } from 'react';
import { useData } from '../../context/DataContext';
import { buildTree, descendantsOf } from '../../utils/orgChart';
import { FormField, Hint } from './profileUi';

/**
 * "Reports To" in the profile edit form. Admin-only to change: it decides who
 * approves this member's proposals, so members can't pick their own manager
 * (mirrors the firestore.rules block); members see it read-only.
 *
 * @param {{ member: Object, value: string|null, onChange: (id: string|null) => void }} props
 */
export default function ManagerPicker({ member, value, onChange }) {
  const { members = [], activeMembers = [], currentUser } = useData();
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

  return (
    <FormField label="Reports To (Manager / Lead)">
      {!currentUser?.isAdmin ? (
        <div style={{ padding: '12px 16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '12px' }}>
          <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
            {selected ? selected.name : 'None / Executive Leadership'}
          </div>
          <Hint>Set by an administrator.</Hint>
        </div>
      ) : selected ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--bg-secondary)', border: '1px solid var(--border-subtle)', borderRadius: '12px', width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: '#9c1b2f', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.9rem' }}>
              {selected.name ? selected.name.charAt(0).toUpperCase() : 'M'}
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>{selected.name}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{selected.role || 'Member'} • {selected.department || 'General'}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            style={{ background: 'transparent', border: 'none', color: '#9c1b2f', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, padding: '6px 12px', borderRadius: '6px', textDecoration: 'underline' }}
          >
            Change / Clear
          </button>
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          <input
            type="text"
            placeholder="🔍 Search people by name, role, or department... (Leave blank if None)"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 250)}
            className="form-input"
            style={{ margin: 0, width: '100%', paddingLeft: '14px', background: 'var(--bg-input)' }}
          />
          {open && (
            <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '12px', boxShadow: '0 12px 30px rgba(0,0,0,0.12)', zIndex: 100, maxHeight: '240px', overflowY: 'auto', marginTop: '6px' }}>
              <div
                onClick={() => pick(null)}
                style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-secondary)', color: 'var(--accent-start)', fontWeight: 700, fontSize: '0.84rem' }}
              >
                <span>🏢 None / Executive Leadership (Report directly to Board)</span>
              </div>
              {filtered.map((m) => (
                <div
                  key={m.id}
                  onClick={() => pick(m.id)}
                  style={{ padding: '12px 16px', cursor: 'pointer', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--bg-card)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-secondary)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--bg-card)'; }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>{m.name}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{m.role || 'Member'} • {m.department || 'General'}</div>
                  </div>
                  <span style={{ fontSize: '0.72rem', background: 'var(--bg-tertiary)', padding: '4px 10px', borderRadius: '12px', color: 'var(--text-secondary)', fontWeight: 700 }}>Select</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </FormField>
  );
}
