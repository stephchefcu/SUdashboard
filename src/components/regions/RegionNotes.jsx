import { useState } from 'react';
import { LuNotebookPen, LuTrash2 } from 'react-icons/lu';
import { Card, SectionTitle, Badge } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { COLOURS } from '../../utils/regions';
import { addRegionNote, deleteRegionNote } from '../../firebase/regions';
import { formatDate } from '../../utils/helpers';

const when = (at) => {
  const ms = at?.toMillis ? at.toMillis() : Date.parse(at || '');
  return Number.isFinite(ms) ? formatDate(new Date(ms + 5 * 3600e3).toISOString().slice(0, 10)) : 'just now';
};

/**
 * Notes on a region, by its manager and the department's leads (admins read
 * them too). The head of that region never sees them — the rules decide that,
 * this card is only shown to those who may (canSteer).
 */
export default function RegionNotes({ region, ctx, notes }) {
  const { me, byId, isAdmin } = ctx;
  const { notify, confirm } = useNotify();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const uid = me?.uid || me?.id;

  const add = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      await addRegionNote(region.id, uid, text);
      setText('');
    } catch (err) {
      notify(err?.message || 'Could not save the note.', 'error');
    } finally { setBusy(false); }
  };
  const remove = async (n) => {
    if (!await confirm({ title: 'Delete this note?', confirmText: 'Delete', tone: 'danger' })) return;
    try { await deleteRegionNote(region.id, n.id); } catch (err) { notify(err?.message || 'Could not delete it.', 'error'); }
  };

  return (
    <Card>
      <SectionTitle icon={LuNotebookPen} count={notes?.length || undefined}>Notes</SectionTitle>
      <p className="ui-muted" style={{ marginTop: 0 }}>For the manager and the department's leads. {region.name}'s head of region doesn't see them.</p>
      <form onSubmit={add} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <textarea className="form-textarea" rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="What's going on here?" aria-label={`New note on ${region.name}`} />
        <button type="submit" className="btn-primary" disabled={busy || !text.trim()} style={{ alignSelf: 'flex-start' }}>Add</button>
      </form>
      {notes === null && <div className="ui-empty">Loading…</div>}
      {notes && notes.length === 0 && <div className="ui-empty">No notes yet.</div>}
      {(notes || []).map((n) => {
        const author = byId.get(n.by);
        return (
          <div key={n.id} className="ui-row region-note">
            <div className="ui-row-main">
              <span className="region-note-text">
                {n.kind === 'override' && (n.colour ? <Badge tone={COLOURS[n.colour]?.tone || 'neutral'}>{COLOURS[n.colour]?.label || n.colour} by hand</Badge> : <Badge tone="neutral">Automatic again</Badge>)}{' '}
                {n.text}
              </span>
              <span className="ui-row-sub">{author?.name || 'Former member'} · {when(n.at)}</span>
            </div>
            {(n.by === uid || isAdmin) && (
              <button type="button" className="card-action-btn hover-danger" aria-label="Delete note" onClick={() => remove(n)}><LuTrash2 /></button>
            )}
          </div>
        );
      })}
    </Card>
  );
}
