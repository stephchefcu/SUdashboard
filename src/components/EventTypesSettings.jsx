import { useState } from 'react';
import { LuPencil, LuTrash2, LuTag } from 'react-icons/lu';
import { useData } from '../context/DataContext';
import { generateId } from '../utils/helpers';

/**
 * Settings card: the event types offered in the event form. Renaming a type
 * renames it on every event that uses it; deleting one moves those events to
 * "General". (Moved here from the Events page to keep that page simple.)
 */
export default function EventTypesSettings() {
  const { events = [], eventTypes = [], saveEventType, deleteEventType, batchUpdateEvents } = useData();
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState('');

  const reset = () => { setEditing(null); setName(''); };

  const handleSave = () => {
    const newName = name.trim();
    if (!newName) return;
    if (editing && editing.name !== newName) {
      const affected = events.filter((e) => e && e.category === editing.name).map((e) => ({ ...e, category: newName }));
      if (affected.length > 0) batchUpdateEvents(affected);
    }
    saveEventType({ id: editing ? editing.id : generateId('et'), name: newName });
    reset();
  };

  const handleDelete = (et) => {
    const affected = events.filter((e) => e && e.category === et.name).map((e) => ({ ...e, category: 'General' }));
    if (affected.length > 0) batchUpdateEvents(affected);
    deleteEventType(et.id);
    if (editing?.id === et.id) reset();
  };

  const iconBtn = { background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '6px', padding: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', color: 'var(--text-secondary)' };

  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '16px', padding: '24px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '12px' }}>
        <div style={{ background: 'rgba(156, 27, 47, 0.1)', color: 'var(--accent-start)', padding: '10px', borderRadius: '10px', display: 'flex' }}>
          <LuTag size={20} />
        </div>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 750, color: 'var(--text-primary)' }}>Event types</h3>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Offered in the event form</span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        <input
          className="form-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSave()}
          placeholder={editing ? 'New name' : 'Add event type (e.g. Social)...'}
          style={{ margin: 0, flex: 1, fontSize: '0.88rem' }}
        />
        <button type="button" className="btn-primary" onClick={handleSave}>{editing ? 'Save' : 'Add'}</button>
        {editing && <button type="button" className="btn-secondary" onClick={reset}>Cancel</button>}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '360px', overflowY: 'auto' }}>
        {eventTypes.map((et) => (
          <div key={et.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
            <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-secondary)' }}>{et.name}</span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button type="button" style={iconBtn} title="Rename" aria-label={`Rename ${et.name}`} onClick={() => { setEditing(et); setName(et.name); }}>
                <LuPencil size={14} />
              </button>
              <button type="button" style={iconBtn} title="Delete" aria-label={`Delete ${et.name}`} onClick={() => handleDelete(et)}>
                <LuTrash2 size={14} />
              </button>
            </div>
          </div>
        ))}
        {eventTypes.length === 0 && (
          <div style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)', fontSize: '0.85rem' }}>No event types yet.</div>
        )}
      </div>
    </div>
  );
}
