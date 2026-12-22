import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../Modal';
import { Badge, Field } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import ConnectSteps from './ConnectSteps';
import { COLOURS } from '../../utils/regions';
import { canSteer } from '../../utils/regionHealth';
import { regionGroupLink, regionReportRemindOne, updateRegion } from '../../firebase/regions';

const PERSON = {
  head: { field: 'headId', label: 'Head of region', title: 'Pick a head of region' },
  manager: { field: 'managerId', label: 'Regional manager', title: 'Pick a regional manager' },
};

/**
 * A region that needs something: why, and the buttons that fix it on the spot.
 * Leads pick people and connect the group; whoever steers the region (never its
 * own head) reminds and reviews. `review` = a week waiting for this person.
 */
export function RegionFixRow({ region, why, fixes = [], sub, review, ctx, onFix }) {
  const { lead, me, base, colourOf } = ctx;
  const { notify } = useNotify();
  const navigate = useNavigate();
  const [busy, setBusy] = useState('');
  const c = colourOf(region);
  const steer = canSteer(region, me, lead);
  const can = fixes.filter((f) => (f === 'remind' ? steer : lead));
  const path = `${base}/${encodeURIComponent(region.id)}`;

  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (err) { notify(err?.message || 'That didn’t work — please try again.', 'error'); } finally { setBusy(''); }
  };
  const remind = () => run('remind', async () => {
    const r = await regionReportRemindOne(region.id);
    notify(`Reminded ${r?.name || 'the head of region'} on Telegram.`, 'success');
  });
  const connect = () => run('connect', async () => onFix({ kind: 'connect', regionId: region.id, link: await regionGroupLink(region.id) }));

  const buttons = [
    review && { key: 'review', label: 'Review report', primary: true, on: () => navigate(`${path}?report=${review}`) },
    can.includes('head') && { key: 'head', label: 'Pick a head', on: () => onFix({ kind: 'head', regionId: region.id }) },
    can.includes('connect') && { key: 'connect', label: region.group?.lost ? 'Connect again' : 'Connect group', on: connect },
    can.includes('manager') && { key: 'manager', label: 'Pick a manager', on: () => onFix({ kind: 'manager', regionId: region.id }) },
    can.includes('remind') && { key: 'remind', label: 'Remind', on: remind },
  ].filter(Boolean);

  return (
    <div className="region-fix" role="group" aria-label={region.name}>
      <div className="region-fix-head">
        <button type="button" className="ui-row-main" onClick={() => navigate(path)}>
          <span className="ui-row-title">{region.name}{sub ? ` · ${sub}` : ''}</span>
          <span className="region-signal-value">{why}</span>
        </button>
        {c && <Badge tone={COLOURS[c.key].tone}>{COLOURS[c.key].label}</Badge>}
      </div>
      {buttons.length > 0 && (
        <div className="region-fix-actions">
          {buttons.map((b) => (
            <button key={b.key} type="button" className={`ui-pill-btn${b.primary ? ' is-primary' : ''}`} disabled={!!busy} onClick={b.on}>{busy === b.key ? '…' : b.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The dialog behind a fix button. `fix` = { kind, regionId, link? }; the region is read live. */
export function RegionFixDialog({ fix, ctx, onClose }) {
  const region = fix ? ctx.regions.find((r) => r.id === fix.regionId) : null;
  if (!region) return null;
  if (fix.kind === 'connect') {
    const connected = region.group && !region.group.lost;
    return (
      <Modal isOpen onClose={onClose} title={`Connect ${region.name}'s group`} subtitle="The bot counts members and activity. It posts nothing and never keeps what people write.">
        {connected ? (
          <>
            <div className="ui-notice" data-tone="success">Connected: {region.group.title || 'the group'}.{region.group.botAdmin ? ' The bot is counting.' : ' Make the bot an admin there so it can count.'}</div>
            <div className="ui-form-actions"><button type="button" className="btn-primary" onClick={onClose}>Done</button></div>
          </>
        ) : <ConnectSteps region={region} link={fix.link} onDone={onClose} />}
      </Modal>
    );
  }
  return <PickPerson key={`${fix.kind}-${region.id}`} person={PERSON[fix.kind]} region={region} ctx={ctx} onClose={onClose} />;
}

function PickPerson({ person, region, ctx, onClose }) {
  const { notify } = useNotify();
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (!id) return;
    setBusy(true);
    try {
      await updateRegion(region.id, { [person.field]: id });
      notify(`${region.name}: ${ctx.byId.get(id)?.name || 'saved'} is now the ${person.label.toLowerCase()}.`, 'success');
      onClose();
    } catch (err) {
      notify(err?.message || 'Could not save.', 'error');
      setBusy(false);
    }
  };
  return (
    <Modal isOpen onClose={() => !busy && onClose()} title={person.title} subtitle={region.name}>
      <form onSubmit={save}>
        <Field label={person.label}>
          <select className="form-select" value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Choose someone…</option>
            {ctx.people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <p className="ui-muted">Only people in {ctx.dept.name} are listed. Add others in the Team tab first.</p>
        <div className="ui-form-actions">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={!id || busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
