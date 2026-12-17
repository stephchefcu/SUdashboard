import { useState } from 'react';
import { LuShieldCheck, LuPencil } from 'react-icons/lu';
import { Card, SectionTitle, Badge, Field } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { COLOURS } from '../../utils/regions';
import { overrideUntil } from '../../utils/regionHealth';
import { setRegionOverride } from '../../firebase/regions';
import { formatDate } from '../../utils/helpers';

const RATING = {
  good: { label: 'Good', tone: 'success' },
  weak: { label: 'Weak', tone: 'warning' },
  bad: { label: 'Bad', tone: 'danger' },
};
const dateOf = (ms) => formatDate(new Date(ms + 5 * 3600e3).toISOString().slice(0, 10));

/**
 * A region's health (phase 2): the four signals and why it has its colour; a
 * colour set by hand, with its reason (only for those who steer the region —
 * the reason lives in its notes); and the form to set one.
 */
export default function RegionHealthCard({ region, health, steer, ctx, notes }) {
  const { me, byId } = ctx;
  const { notify } = useNotify();
  const [open, setOpen] = useState(false);
  const [colour, setColour] = useState('R');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { auto, signals = [], override } = health;
  const reasonNote = override && Array.isArray(notes) ? notes.find((n) => n.kind === 'override' && n.colour === override.colour) : null;
  const setter = override ? byId.get(override.by) : null;
  const uid = me?.uid || me?.id;

  const save = async (e) => {
    e.preventDefault();
    if (reason.trim().length < 3) { setError('Say why — it goes in the notes, for the leads and the manager.'); return; }
    setBusy(true);
    try {
      const until = overrideUntil();
      await setRegionOverride(region.id, uid, colour, reason, until);
      notify(`${region.name} is ${COLOURS[colour].label.toLowerCase()} until ${dateOf(until.getTime() - 1)}.`, 'success');
      setOpen(false); setReason(''); setError('');
    } catch (err) {
      notify(err?.message || 'Could not save.', 'error');
    } finally { setBusy(false); }
  };
  const clear = async () => {
    setBusy(true);
    try {
      await setRegionOverride(region.id, uid, null, 'Back to the automatic colour', new Date());
      notify('Back to the automatic colour.', 'success');
    } catch (err) {
      notify(err?.message || 'Could not save.', 'error');
    } finally { setBusy(false); }
  };

  return (
    <Card>
      <SectionTitle icon={LuShieldCheck} action={auto?.key ? <Badge tone={COLOURS[auto.key].tone}>{COLOURS[auto.key].label} · suggested</Badge> : null}>Health</SectionTitle>
      {signals.map((s) => (
        <div key={s.key} className="ui-row region-signal">
          <div className="ui-row-main">
            <span className="ui-row-title">{s.label}</span>
            <span className="region-signal-value">{s.value}</span>
          </div>
          {s.rating ? <Badge tone={RATING[s.rating].tone}>{RATING[s.rating].label}</Badge> : <Badge tone="neutral">Can’t tell yet</Badge>}
        </div>
      ))}
      <p className="ui-muted" style={{ marginBottom: 0 }}>
        {auto?.why}{auto?.why ? '. ' : ''}Two bad signals, or a group silent too long, make it red; green has no bad and at most one weak.
      </p>

      {override && (
        <div className="ui-notice" data-tone="info" style={{ marginTop: 12 }}>
          <b>{COLOURS[override.colour].label}, set by hand</b> until {dateOf(override.untilMs - 1)}{setter ? ` by ${setter.name}` : ''}.
          {reasonNote ? <> Reason: “{reasonNote.text}”</> : null}
        </div>
      )}

      {steer && !open && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="btn-secondary" onClick={() => setOpen(true)}><LuPencil aria-hidden="true" /> Set a different colour</button>
          {override && <button type="button" className="btn-secondary" onClick={clear} disabled={busy}>Back to automatic</button>}
        </div>
      )}
      {steer && open && (
        <form onSubmit={save} noValidate style={{ marginTop: 12 }}>
          <Field label="Colour">
            <select className="form-select" value={colour} onChange={(e) => setColour(e.target.value)}>
              {['G', 'Y', 'R'].map((k) => <option key={k} value={k}>{COLOURS[k].label}</option>)}
            </select>
          </Field>
          <Field label="Why" required error={error} hint="Kept in the notes. The head of region doesn't see it. Lasts until the end of the month.">
            <textarea className="form-textarea" rows={2} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} placeholder="e.g. Head being replaced" />
          </Field>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn-primary" disabled={busy}>Save</button>
            <button type="button" className="btn-secondary" onClick={() => { setOpen(false); setError(''); }}>Cancel</button>
          </div>
        </form>
      )}
    </Card>
  );
}
