import { useState } from 'react';
import { LuSettings2, LuMap, LuDownload, LuToggleRight, LuTrash2, LuShieldCheck } from 'react-icons/lu';
import { CardHeader, Card, Field, FieldRow } from '../ui';
import { useNotify } from '../../context/NotificationContext';
import { hasRegions } from '../../utils/regions';
import { DEFAULT_RULES, RULE_LIMITS, TRIAL_DAYS, healthState, rulesOf } from '../../utils/regionHealth';
import { formatDate } from '../../utils/helpers';
import { addRegion, deleteRegion, setDeptFeatures, updateDeptTools, updateRegion } from '../../firebase/regions';

/**
 * Your department → Settings (the head, deputies and admins). Saved as you go,
 * like the app's Settings page.
 */
export default function SettingsTab({ ctx, onImport }) {
  const { dept, regions, words, isAdmin, me } = ctx;
  const { notify, confirm } = useNotify();
  const [one, setOne] = useState(dept.units?.one || '');
  const [many, setMany] = useState(dept.units?.many || '');
  const [name, setName] = useState('');

  const saveWords = async () => {
    const units = { one: one.trim().slice(0, 30), many: many.trim().slice(0, 30) };
    if ((dept.units?.one || '') === units.one && (dept.units?.many || '') === units.many) return;
    try {
      await updateDeptTools(dept.id, { units });
      notify('Saved.', 'success');
    } catch (err) { notify(err?.message || 'Could not save.', 'error'); }
  };
  const add = async (e) => {
    e.preventDefault();
    const n = name.trim().slice(0, 40);
    if (!n) return;
    if (regions.some((r) => r.name.toLowerCase() === n.toLowerCase())) { notify(`“${n}” is already there.`, 'error'); return; }
    try {
      await addRegion({ deptId: dept.id, name: n, order: regions.reduce((mx, r) => Math.max(mx, Number(r.order) || 0), 0) + 1 }, me?.uid || me?.id);
      setName('');
      notify(`“${n}” added.`, 'success');
    } catch (err) { notify(err?.message || 'Could not add it.', 'error'); }
  };
  const rename = async (r, value) => {
    const n = value.trim().slice(0, 40);
    if (!n || n === r.name) return;
    try { await updateRegion(r.id, { name: n }); notify(`Renamed to “${n}”.`, 'success'); } catch (err) { notify(err?.message || 'Could not rename.', 'error'); }
  };
  const remove = async (r) => {
    if (r.group) { notify(`Disconnect ${r.name}'s group first (on its page).`, 'error'); return; }
    if (!await confirm({ title: `Remove ${r.name}?`, message: 'Its December numbers and counts go with it. Projects and events that name it keep their other details.', confirmText: 'Remove', tone: 'danger' })) return;
    try { await deleteRegion(r.id); notify(`${r.name} removed.`, 'success'); } catch (err) { notify(err?.message || 'Could not remove it.', 'error'); }
  };
  const toggleRegions = async () => {
    const on = hasRegions(dept);
    if (on && !await confirm({ title: `Turn regions off for ${dept.name}?`, message: 'Its members lose "Your department". Nothing is deleted; turning it on again brings everything back.', confirmText: 'Turn off', tone: 'danger' })) return;
    const features = (Array.isArray(dept.features) ? dept.features : []).filter((f) => f !== 'regions');
    try {
      await setDeptFeatures(dept.id, on ? features : [...features, 'regions']);
      notify(on ? 'Turned off.' : `Regions are on for ${dept.name}.`, 'success');
    } catch (err) { notify(err?.message || 'Could not save.', 'error'); }
  };
  const decemberDone = regions.some((r) => r.december);

  return (
    <div className="region-stack">
      <p className="ui-muted" style={{ margin: 0 }}>Saved as you go. The head, deputies and SU admins can change these.</p>

      <Card>
        <CardHeader icon={LuSettings2} subtitle={`What ${dept.name} calls its units — used on every screen here.`}>Names</CardHeader>
        <FieldRow min={160}>
          <Field label="One"><input className="form-input" value={one} placeholder="region" maxLength={30} onChange={(e) => setOne(e.target.value)} onBlur={saveWords} /></Field>
          <Field label="Many"><input className="form-input" value={many} placeholder="regions" maxLength={30} onChange={(e) => setMany(e.target.value)} onBlur={saveWords} /></Field>
        </FieldRow>
      </Card>

      <Card>
        <CardHeader icon={LuMap} subtitle={`${regions.length} ${regions.length === 1 ? words.one : words.many}. Rename in place; remove only once its group is disconnected.`}>{words.Many}</CardHeader>
        {regions.map((r) => (
          <div key={r.id} className="ui-list-item">
            <input className="form-input" defaultValue={r.name} maxLength={40} aria-label={`Name of ${r.name}`}
              onBlur={(e) => rename(r, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            <span className="ui-row-sub" style={{ whiteSpace: 'nowrap' }}>{r.group ? 'Group connected' : 'No group'}</span>
            <button type="button" className="card-action-btn hover-danger" aria-label={`Remove ${r.name}`} onClick={() => remove(r)}><LuTrash2 /></button>
          </div>
        ))}
        {regions.length === 0 && <div className="ui-empty">None yet.</div>}
        <form onSubmit={add} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <input className="form-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={`New ${words.one}`} maxLength={40} aria-label={`New ${words.one}`} />
          <button type="submit" className="btn-primary" disabled={!name.trim()}>Add</button>
        </form>
      </Card>

      <HealthSettings dept={dept} words={words} />

      {!decemberDone && (
        <Card variant="quiet">
          <CardHeader icon={LuDownload} subtitle="The 13 regions with December's counts, colours, managers and heads. Regions already here are skipped." action={<button type="button" className="btn-secondary" onClick={onImport}>Load</button>}>
            December's Health Map
          </CardHeader>
        </Card>
      )}

      {isAdmin && (
        <Card variant="quiet">
          <CardHeader icon={LuToggleRight} subtitle="Admins only. Decides whether this department's members get “Your department”."
            action={<button type="button" className={hasRegions(dept) ? 'btn-secondary' : 'btn-primary'} onClick={toggleRegions}>{hasRegions(dept) ? 'Turn off' : 'Turn on'}</button>}>
            Regions for {dept.name}: {hasRegions(dept) ? 'on' : 'off'}
          </CardHeader>
        </Card>
      )}
    </div>
  );
}

const RULE_FIELDS = [
  ['growthGood', 'Growth over 4 weeks counts as good from', '%', 'Shrinking is bad.'],
  ['lifeDays', 'Group life is good with posts on at least', 'of 7 days', null],
  ['lifeShare', '…and at least this share of members posting', '%', 'No posts in 7 days is bad.'],
  ['headGood', 'The head of region posted within', 'days: good', null],
  ['headBad', 'No post from the head for', 'days: bad', 'In between is weak.'],
  ['silentRed', 'The whole group silent for', 'days: red', 'Whatever the other signals say.'],
];

/** Automatic colours (phase 2): start the trial, open it, stop it; the head's numbers. */
function HealthSettings({ dept, words }) {
  const { notify, confirm } = useNotify();
  const state = healthState(dept);
  const rules = rulesOf(dept);
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.keys(DEFAULT_RULES).map((k) => [k, String(rules[k])])));
  const day = (iso) => formatDate(String(iso).slice(0, 10));

  const save = async (patch, msg) => {
    try { await updateDeptTools(dept.id, patch); notify(msg, 'success'); } catch (err) { notify(err?.message || 'Could not save.', 'error'); }
  };
  const start = () => save({ health: { startedAt: new Date().toISOString() } },
    `Automatic colours are on. Only leads and managers see them for ${TRIAL_DAYS / 7} weeks.`);
  const openNow = () => save({ health: { ...(dept.health || {}), openedAt: new Date().toISOString() } }, `Everyone in ${dept.name} now sees the automatic colours.`);
  const stop = async () => {
    if (!await confirm({ title: 'Turn automatic colours off?', message: "The map goes back to December's colours. Colours set by hand and notes are kept.", confirmText: 'Turn off', tone: 'danger' })) return;
    save({ health: null }, "Back to December's colours.");
  };
  const saveRule = (k) => {
    const [lo, hi] = RULE_LIMITS[k];
    const n = Number(draft[k]);
    if (draft[k] === '' || !Number.isFinite(n) || n < lo || n > hi) {
      notify(`Use a number from ${lo} to ${hi}.`, 'error');
      setDraft((d) => ({ ...d, [k]: String(rules[k]) }));
      return;
    }
    if (n === rules[k]) return;
    save({ healthRules: { ...(dept.healthRules || {}), [k]: n } }, 'Saved. The map uses it now.');
  };

  return (
    <Card>
      <CardHeader icon={LuShieldCheck} subtitle={`Each ${words.one}'s colour from four signals the bot and the dashboard see: growth, group life, the head of ${words.one} present, events held.`}
        action={!state.started
          ? <button type="button" className="btn-primary" onClick={start}>Start the trial</button>
          : <button type="button" className="btn-secondary" onClick={stop}>Turn off</button>}>
        Automatic colours: {!state.started ? 'off' : state.open ? 'on for everyone' : 'on trial'}
      </CardHeader>
      {!state.started && <p className="ui-muted">Until then the map shows December's colours. For the first {TRIAL_DAYS / 7} weeks only the head, deputies, managers and admins see the new colours, so you can tune the numbers below.</p>}
      {state.started && !state.open && (
        <div className="ui-notice" data-tone="info" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span>On trial since {day(state.startedAt)}: everyone else sees them from {day(state.opensAt)}.</span>
          <button type="button" className="btn-secondary" onClick={openNow}>Show everyone now</button>
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        {RULE_FIELDS.map(([k, label, unit, note]) => (
          <div key={k} className="ui-list-item">
            <label htmlFor={`rule-${k}`} style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block' }}>{label}</span>
              {note && <span className="ui-row-sub" style={{ whiteSpace: 'normal' }}>{note}</span>}
            </label>
            <input id={`rule-${k}`} className="form-input" type="number" inputMode="numeric" min={RULE_LIMITS[k][0]} max={RULE_LIMITS[k][1]}
              style={{ width: 80 }} value={draft[k]} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))}
              onBlur={() => saveRule(k)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            <span className="ui-row-sub" style={{ whiteSpace: 'nowrap', minWidth: 64 }}>{unit}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
