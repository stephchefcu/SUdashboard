import { useRef, useState } from 'react';
import { LuPlus, LuCheck, LuPencil, LuTrash2 } from 'react-icons/lu';
import { checkNewName } from '../../utils/settingsLists';

/**
 * One of Settings' editable lists (cities, campuses, departments, event types):
 * an add box that doubles as the rename box, then the rows. A name already on
 * the list — in any capitals — is refused with a note instead of being added
 * twice. The card decides what adding / renaming / removing does.
 *   noun         'city', 'campus', 'department', 'event type' (labels)
 *   items        [{ key, name, sub?, extra? }]  (sub: a line under the name;
 *                extra: a control on the row, e.g. the head picker)
 *   onAdd(name), onRename(item, name), onRemove(item) — may be async; onAdd /
 *   onRename resolving false keeps the typed text (nothing was saved)
 */
export default function NameList({ noun, placeholder, items, onAdd, onRename, onRemove, empty }) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Bumped whenever the box starts something new (typing, Rename, Cancel), so a
  // save that finishes late doesn't clear a rename started while it was running.
  const turn = useRef(0);

  const reset = () => { turn.current += 1; setText(''); setEditing(null); setError(''); };

  const submit = async () => {
    const names = items.map((i) => i.name);
    const check = checkNewName(names, text, editing?.name);
    if (!check.ok) {
      setError(check.reason === 'duplicate' ? `“${check.existing}” is already on the list.` : '');
      return;
    }
    if (editing && check.name === editing.name) { reset(); return; }
    setBusy(true);
    const mine = turn.current;
    try {
      const done = editing ? await onRename(editing, check.name) : await onAdd(check.name);
      // false: not done — keep what was typed; moved on meanwhile: leave the new thing alone
      if (done !== false && turn.current === mine) reset();
    } finally {
      setBusy(false);
    }
  };

  const startRename = (item) => { turn.current += 1; setEditing(item); setText(item.name); setError(''); };

  return (
    <>
      <div style={{ display: 'flex', gap: '8px', marginBottom: error ? '6px' : '16px' }}>
        <input
          type="text"
          className="form-input"
          value={text}
          onChange={(e) => { turn.current += 1; setText(e.target.value); if (error) setError(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape' && editing) reset(); }}
          placeholder={editing ? `New name for ${editing.name}` : placeholder}
          aria-label={editing ? `New name for ${noun} ${editing.name}` : `New ${noun}`}
          aria-invalid={error ? true : undefined}
          style={{ margin: 0, flex: 1, minWidth: 0, fontSize: '0.88rem' }}
        />
        <button type="button" className="btn-primary ui-icon-btn" onClick={submit} disabled={busy}
          aria-label={editing ? 'Save the new name' : `Add ${noun}`}>
          {editing ? <LuCheck size={18} /> : <LuPlus size={18} />}
        </button>
        {editing && <button type="button" className="btn-secondary" onClick={reset}>Cancel</button>}
      </div>
      {error && <div className="ui-field-error" role="alert" style={{ margin: '0 0 12px' }}>{error}</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '420px', overflowY: 'auto' }}>
        {items.map((item) => (
          <div key={item.key} className="ui-list-item" style={{ flexWrap: 'wrap', gap: '8px' }}>
            <span style={{ flex: '1 1 120px', minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}>{item.name}</span>
              {item.sub && <span className="ui-row-sub">{item.sub}</span>}
            </span>
            {item.extra}
            <span style={{ display: 'flex', gap: '6px' }}>
              {onRename && (
                <button type="button" className="card-action-btn" title="Rename" aria-label={`Rename ${noun} ${item.name}`} onClick={() => startRename(item)}>
                  <LuPencil size={14} />
                </button>
              )}
              <button type="button" className="card-action-btn hover-danger" title="Remove" aria-label={`Remove ${noun} ${item.name}`} onClick={() => onRemove(item)}>
                <LuTrash2 size={15} />
              </button>
            </span>
          </div>
        ))}
        {items.length === 0 && <div className="ui-empty">{empty}</div>}
      </div>
    </>
  );
}
