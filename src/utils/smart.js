// SMART goals for projects (Specific, Measurable, Achievable, Relevant,
// Time-bound). A nudge, never a requirement: a project saves with any of it
// missing; the check only shows what's still open. Pure — the project form,
// cards, the project page and Needs you read it.
//
// Fields on a project (all optional):
//   goal         what done looks like ("A freshers' fair with 20 society stalls")
//   targetValue  the number aimed for (150)
//   targetUnit   what it counts ("attendees")
//   actualValue  the number reached, recorded once it's finished
//   why          why it matters, in the project's own words
//   aimId        the term aim it serves (settings/aims, picked by admins)
//   startDate    YYYY-MM-DD; dueDate is the existing field

const DAY = 864e5;
const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** A positive number from a form value, else null ("", "abc", -3 → null). */
export function cleanNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

const people = (p) => (Array.isArray(p?.assignedMembers) ? p.assignedMembers.filter(Boolean).length : 0);

/**
 * The term's aims (settings/aims.list: [{ id, name }]), set by admins in
 * Settings → Workflow. Ids, not names, are stored on projects, so a rename
 * keeps every link; a removed aim simply stops counting (and Undo brings
 * the links back).
 */
export function aimsList(settings = {}) {
  const list = settings?.aims?.list;
  return Array.isArray(list) ? list.filter((a) => a && typeof a.id === 'string' && text(a.name)) : [];
}

/** The aim a project serves, or null (none, or one that was removed). */
export const aimOf = (p, aims = []) => (p?.aimId ? aims.find((a) => a.id === p.aimId) || null : null);

/** A new aim id: short, random, not one already used. */
export function newAimId(aims = [], rand = Math.random) {
  for (;;) {
    const id = `aim-${rand().toString(36).slice(2, 8)}`;
    if (id.length > 5 && !aims.some((a) => a.id === id)) return id;
  }
}

/**
 * The five parts, each { key, name, ok, hint } — `hint` says what to add.
 * `aims` (the term's aims): R is lit by an aim it serves or its own "why".
 */
export function smartCheck(p = {}, aims = []) {
  const target = cleanNumber(p.targetValue);
  const datesOk = !!p.dueDate && (!p.startDate || p.startDate <= p.dueDate);
  return [
    { key: 'S', name: 'Specific', ok: text(p.goal).length > 0, hint: 'Say what done looks like.' },
    { key: 'M', name: 'Measurable', ok: target !== null && target > 0 && text(p.targetUnit).length > 0, hint: 'Set a number to aim for, and what it counts.' },
    { key: 'A', name: 'Achievable', ok: people(p) > 0, hint: 'Put people on it.' },
    { key: 'R', name: 'Relevant', ok: !!aimOf(p, aims) || text(p.why).length > 0, hint: aims.length ? 'Pick the term aim it serves, or say why it matters.' : 'Say why it matters.' },
    { key: 'T', name: 'Time-bound', ok: datesOk, hint: p.dueDate ? 'The start is after the due date.' : 'Set a due date.' },
  ];
}

export const smartScore = (p, aims) => smartCheck(p, aims).filter((x) => x.ok).length;

const fmtNum = (n) => n.toLocaleString('en-GB');

/** "150 attendees", or '' without a target. */
export function targetText(p = {}) {
  const t = cleanNumber(p.targetValue);
  if (t === null || t <= 0) return '';
  return [fmtNum(t), text(p.targetUnit)].filter(Boolean).join(' ');
}

/**
 * The result against the target: { actual, target, share (0–…), hit, text }
 * ("162 of 150 attendees · 108%"), or null until a result is recorded.
 */
export function resultOf(p = {}) {
  const actual = cleanNumber(p.actualValue);
  const target = cleanNumber(p.targetValue);
  if (actual === null || target === null || target <= 0) return null;
  const share = actual / target;
  const unit = text(p.targetUnit);
  return { actual, target, share, hit: actual >= target, text: `${fmtNum(actual)} of ${fmtNum(target)}${unit ? ` ${unit}` : ''} · ${Math.round(share * 100)}%` };
}

const finished = (p) => ['done', 'archived'].includes(String(p?.status || '').toLowerCase());

/**
 * Should the project's people be asked for its result? Finished, with a target
 * and no result yet, and finished in the last 30 days (by completedAt, else the
 * due date) — old projects aren't dug up.
 */
export function needsResult(p, now = Date.now()) {
  if (!p || !finished(p) || !targetText(p) || cleanNumber(p.actualValue) !== null) return false;
  const when = Date.parse(p.completedAt || (p.dueDate ? `${p.dueDate}T12:00:00Z` : ''));
  return Number.isFinite(when) && now - when <= 30 * DAY && when - now <= DAY;
}

/** Form values → the stored SMART fields (blank ones become undefined, i.e. removed). */
export function smartFields(form = {}) {
  const or = (v) => (v === null || v === '' ? undefined : v);
  return {
    goal: or(text(form.goal).slice(0, 200)),
    targetValue: or(cleanNumber(form.targetValue)),
    targetUnit: or(text(form.targetUnit).slice(0, 40)),
    actualValue: or(cleanNumber(form.actualValue)),
    why: or(text(form.why).slice(0, 300)),
    aimId: or(/^[\w-]{1,40}$/.test(String(form.aimId || '')) ? form.aimId : ''),
    startDate: or(/^\d{4}-\d{2}-\d{2}$/.test(String(form.startDate || '')) ? form.startDate : ''),
  };
}

const counted = (p) => p && !['denied', 'cancelled'].includes(String(p.status || '').toLowerCase());

/**
 * Project goals at a glance (Analytics), from the projects loaded (history
 * included there). `since` (ms) limits it to projects finished or due since then.
 *   targeted   finished projects that had a target
 *   withResult of those, how many recorded one; hit = how many reached it
 *   smart      open + finished projects with all five letters / counted
 *   results    [{ project, result }] newest first
 *   byAim      [{ aim, open, finished, hit }] in the aims' order — aims with no
 *              projects stay in, so an aim nobody works on shows up
 *   noAim      counted projects with no (current) aim
 */
export function goalStats(projects = [], aims = [], since = 0) {
  const when = (p) => Date.parse(p.completedAt || (p.dueDate ? `${p.dueDate}T12:00:00Z` : '')) || 0;
  const list = projects.filter(counted).filter((p) => !since || !finished(p) || when(p) >= since);
  const done = list.filter(finished);
  const targeted = done.filter((p) => targetText(p));
  const results = targeted.map((p) => ({ project: p, result: resultOf(p) })).filter((r) => r.result)
    .sort((a, b) => when(b.project) - when(a.project));
  const live = list.filter((p) => String(p.status || '').toLowerCase() !== 'proposed');
  const byAim = aims.map((aim) => {
    const mine = live.filter((p) => p.aimId === aim.id);
    const fin = mine.filter(finished);
    return { aim, open: mine.length - fin.length, finished: fin.length, hit: fin.filter((p) => resultOf(p)?.hit).length };
  });
  return {
    total: live.length,
    targeted: targeted.length,
    withResult: results.length,
    hit: results.filter((r) => r.result.hit).length,
    smart: live.filter((p) => smartScore(p, aims) === 5).length,
    results,
    byAim,
    noAim: live.filter((p) => !aimOf(p, aims)).length,
  };
}
