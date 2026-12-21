// Secret Santa (temporary) — the admins' panel under /santa. Every action is a
// santaAdmin call (requireAdmin on the server). It never sees who has whom:
// the server doesn't send pairs to anyone. See functions/santa.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { LuSettings, LuShuffle, LuUsers, LuPencil, LuTrash2, LuLink, LuCopy, LuPower, LuTriangleAlert, LuUndo2 } from 'react-icons/lu';
import { useNotify } from '../context/NotificationContext';
import { CardHeader, Field, FieldRow, Badge, StatTile } from '../components/ui';
import Modal from '../components/Modal';
import WishlistFields from './WishlistFields';
import { santaAdmin, linkFor, copyText } from './santaApi';

const NO_SETTINGS = { open: true, budget: '', date: '', time: '', place: '' };

export default function SantaAdmin({ onChanged }) {
  const { notify, confirm } = useNotify();
  const [view, setView] = useState(null);
  const [settings, setSettings] = useState(NO_SETTINGS);
  const [busy, setBusy] = useState('');
  const [editing, setEditing] = useState(null);
  const [editError, setEditError] = useState('');
  const [newLink, setNewLink] = useState(null);

  // Typed-but-unsaved settings win over anything the server sends back: a slow
  // first load (or React's double load in development) used to land after the
  // organiser had started typing and wipe the fields. Saving clears this.
  const edited = useRef(false);
  const take = useCallback((v, { saved = false } = {}) => {
    setView(v);
    if (saved) edited.current = false;
    if (!edited.current) setSettings(v.config || NO_SETTINGS);
  }, []);

  // Only the organiser gets the tools (the server decides); any other admin sees nothing.
  const [denied, setDenied] = useState(false);
  useEffect(() => {
    let live = true;
    santaAdmin({ op: 'list' })
      .then((v) => { if (live) take(v); })
      .catch((err) => {
        if (!live) return;
        if (err?.code === 'functions/permission-denied') setDenied(true);
        else notify(err?.message || 'Couldn’t load the admin view.', 'error');
      });
    return () => { live = false; };
  }, [take, notify]);

  /** Run one admin op; returns the result, or null when it failed (the error is toasted). */
  const run = async (tag, data, done) => {
    setBusy(tag);
    try {
      const res = await santaAdmin(data);
      if (res && 'people' in res) take(res, { saved: data.op === 'settings' });
      if (done) notify(done, 'success');
      onChanged?.();
      return res;
    } catch (err) {
      notify(err?.message || 'That didn’t work — please try again.', 'error');
      return null;
    } finally {
      setBusy('');
    }
  };

  if (denied) return null;
  if (!view) return <section className="ui-card ui-card-lg santa-admin santa-muted" aria-busy="true">Loading the admin view…</section>;

  const set = (k) => (e) => {
    const value = k === 'open' ? e.target.checked : e.target.value;
    edited.current = true;
    setSettings((s) => ({ ...s, [k]: value }));
  };
  const running = !!view.config;
  const n = view.people.length;

  const saveSettings = (e) => {
    e.preventDefault();
    run('settings', { op: 'settings', ...settings }, running ? 'Settings saved.' : 'Secret Santa is open — share the link.');
  };

  const start = async () => {
    if (view.started) {
      const ok = await confirm({
        title: 'Shuffle again?',
        message: 'Everyone gets a new person. Anyone who already bought a gift will have bought it for the wrong person — only do this if something went wrong.',
        confirmText: 'Shuffle again',
        tone: 'danger',
      });
      if (ok) run('start', { op: 'start', again: true }, 'Names shuffled again.');
      return;
    }
    const ok = await confirm({
      title: `Draw names for ${n} people?`,
      message: 'Each person gets someone at random, never themselves. Nobody — admins included — can see who has whom. People who join later are slotted in.',
      confirmText: 'Draw names',
    });
    if (ok) run('start', { op: 'start' }, 'Names drawn — everyone can see their person now.');
  };

  const undraw = async () => {
    const ok = await confirm({
      title: 'Remove the pairs?',
      message: 'Everyone’s person disappears and their page goes back to “Names will be drawn soon”. “Gift ready” is cleared too. The pairs are deleted — nobody, you included, can ever see them. People can keep joining, and you can draw again whenever you’re ready.',
      confirmText: 'Remove the pairs',
      tone: 'danger',
    });
    if (ok) run('undraw', { op: 'undraw' }, 'Pairs removed — draw again when you’re ready.');
  };

  const remove = async (p) => {
    const ok = await confirm({
      title: `Remove ${p.name}?`,
      message: view.started
        ? 'Their wishlist goes. Whoever was buying for them gets their person instead — nobody else changes.'
        : 'Their wishlist goes and their link stops working.',
      confirmText: 'Remove',
      tone: 'danger',
    });
    if (ok) run(`delete-${p.id}`, { op: 'delete', id: p.id }, `${p.name} removed.`);
  };

  const relink = async (p) => {
    const ok = await confirm({
      title: `New link for ${p.name}?`,
      message: 'Their old link stops working. Send them the new one without opening it — opening it would show you who they’re buying for.',
      confirmText: 'Make a new link',
    });
    if (!ok) return;
    const res = await run(`relink-${p.id}`, { op: 'relink', id: p.id });
    if (res?.key) setNewLink({ name: p.name, link: linkFor(res.key) });
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editing.name.trim()) { setEditError('Please write a name.'); return; }
    const res = await run('edit', { op: 'edit', ...editing }, 'Saved.');
    if (res) setEditing(null);
  };

  const end = async () => {
    const ok = await confirm({
      title: 'End Secret Santa?',
      message: `This deletes everything: ${n === 1 ? '1 person' : `${n} people`}, their wishlists and the draw. Personal links stop working. It can’t be undone.`,
      confirmText: 'End and delete everything',
      tone: 'danger',
    });
    if (ok) run('end', { op: 'end' }, 'Secret Santa ended — everything is deleted.');
  };

  return (
    <section className="santa-admin" aria-label="Organiser tools">
      <div>
        <h2 className="ui-section-title is-lg santa-admin-title">Organiser tools</h2>
        <p className="santa-muted">Only the organiser sees this part of the page.</p>
      </div>

      <form className="ui-card ui-card-lg ui-form" onSubmit={saveSettings} noValidate>
        <CardHeader icon={LuSettings} subtitle={running ? 'What everyone sees at the top of the page' : 'Nothing is open yet — set it up and save to open joining'}>
          Settings
        </CardHeader>
        <label className="santa-check">
          <input type="checkbox" checked={settings.open} onChange={set('open')} />
          <span>Joining is open</span>
        </label>
        <FieldRow>
          <Field label="Budget" optional><input className="form-input" value={settings.budget} onChange={set('budget')} maxLength={40} placeholder="e.g. 100 000 sum" /></Field>
          <Field label="Place" optional><input className="form-input" value={settings.place} onChange={set('place')} maxLength={120} /></Field>
        </FieldRow>
        <FieldRow>
          <Field label="Gift exchange date" optional><input type="date" className="form-input" value={settings.date} onChange={set('date')} /></Field>
          <Field label="Time" optional><input type="time" className="form-input" value={settings.time} onChange={set('time')} /></Field>
        </FieldRow>
        <div className="santa-actions">
          <button type="submit" className="btn-primary" disabled={busy === 'settings'}>{running ? 'Save settings' : 'Open Secret Santa'}</button>
        </div>
      </form>

      {running && (
        <div className="ui-card ui-card-lg">
          <CardHeader icon={LuShuffle} subtitle={view.started ? 'Names are drawn. Who has whom is secret — even from admins.' : 'When everyone has joined, draw the names.'}>
            Draw
          </CardHeader>
          <div className="santa-stats">
            <StatTile icon={LuUsers} label="People" value={n} />
            {view.started && <StatTile label="Gifts ready" value={`${view.giftsReady}/${n}`} />}
          </div>
          <div className="santa-actions">
            <button type="button" className={view.started ? 'btn-secondary' : 'btn-primary'} disabled={busy === 'start' || n < 2} onClick={start}>
              <LuShuffle aria-hidden="true" /> {view.started ? 'Shuffle again' : 'Start — draw names'}
            </button>
            {view.started && (
              <button type="button" className="btn-secondary" disabled={busy === 'undraw'} onClick={undraw}>
                <LuUndo2 aria-hidden="true" /> Remove the pairs
              </button>
            )}
            {n < 2 && <span className="santa-muted">At least 2 people need to join first.</span>}
          </div>
        </div>
      )}

      {running && (
        <div className="ui-card ui-card-lg">
          <CardHeader icon={LuUsers} subtitle="Edit a wishlist, make a new link for someone who lost theirs, or remove someone.">
            People ({n})
          </CardHeader>
          {n === 0 && <p className="ui-empty">Nobody has joined yet.</p>}
          {view.duplicates > 0 && (
            <p className="santa-warning" role="status">
              <LuTriangleAlert aria-hidden="true" />
              <span>{view.duplicates} people share a name with someone else — someone may have joined twice (or lost their link and joined again). Check them{view.started ? '' : ' before the draw'} and remove the extra one.</span>
            </p>
          )}
          <ul className="santa-people">
            {view.people.map((p) => (
              <li key={p.id} className="ui-list-item">
                <div className="santa-person">
                  <span className="ui-item-title">{p.name}</span>
                  {p.sameAs?.length > 0 && <Badge tone="warning">Same name as {p.sameAs.length === 1 ? 'another' : `${p.sameAs.length} others`}</Badge>}
                  {view.started && p.giftReady && <Badge tone="success">Gift ready</Badge>}
                  {(p.likes || p.dislikes || p.size) && (
                    <span className="santa-muted santa-person-note">{[p.likes, p.dislikes && `Avoid: ${p.dislikes}`, p.size && `Size ${p.size}`].filter(Boolean).join(' · ')}</span>
                  )}
                </div>
                <div className="santa-row-btns">
                  <button type="button" className="card-action-btn" aria-label={`Edit ${p.name}`} title="Edit" onClick={() => { setEditing({ id: p.id, name: p.name, likes: p.likes, dislikes: p.dislikes, size: p.size }); setEditError(''); }}><LuPencil /></button>
                  <button type="button" className="card-action-btn" aria-label={`New link for ${p.name}`} title="New link" disabled={busy === `relink-${p.id}`} onClick={() => relink(p)}><LuLink /></button>
                  <button type="button" className="card-action-btn hover-danger" aria-label={`Remove ${p.name}`} title="Remove" disabled={busy === `delete-${p.id}`} onClick={() => remove(p)}><LuTrash2 /></button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {running && (
        <div className="ui-card ui-card-lg">
          <CardHeader icon={LuPower} subtitle="When it’s over: deletes every wishlist, link and the draw.">End</CardHeader>
          <button type="button" className="btn-danger" disabled={busy === 'end'} onClick={end}>End Secret Santa</button>
        </div>
      )}

      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title={editing ? `Edit ${editing.name || 'person'}` : 'Edit'}>
        {editing && (
          <form className="ui-form" onSubmit={saveEdit} noValidate>
            <WishlistFields value={editing} onChange={setEditing} error={editError} nameLabel="Name" />
            <div className="ui-form-actions">
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy === 'edit'}>Save</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal isOpen={!!newLink} onClose={() => setNewLink(null)} title={newLink ? `New link for ${newLink.name}` : 'New link'}>
        {newLink && (
          <div className="ui-form">
            <p className="santa-muted">Send this to {newLink.name}. Don’t open it yourself — it shows who they’re buying for.</p>
            <div className="santa-link-row">
              <input className="form-input" readOnly value={newLink.link} aria-label={`New link for ${newLink.name}`} onFocus={(e) => e.target.select()} />
              <button type="button" className="btn-secondary" onClick={async () => notify(await copyText(newLink.link) ? 'Link copied.' : 'Copy it from the box.', 'success')}>
                <LuCopy aria-hidden="true" /> Copy
              </button>
            </div>
            <div className="ui-form-actions"><button type="button" className="btn-primary" onClick={() => setNewLink(null)}>Done</button></div>
          </div>
        )}
      </Modal>
    </section>
  );
}
