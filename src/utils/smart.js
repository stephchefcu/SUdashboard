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
//   why          why it matters (until term priorities exist)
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

/** The five parts, each { key, name, ok, hint } — `hint` says what to add. */
export function smartCheck(p = {}) {
  const target = cleanNumber(p.targetValue);
  const datesOk = !!p.dueDate && (!p.startDate || p.startDate <= p.dueDate);
  return [
    { key: 'S', name: 'Specific', ok: text(p.goal).length > 0, hint: 'Say what done looks like.' },
    { key: 'M', name: 'Measurable', ok: target !== null && target > 0 && text(p.targetUnit).length > 0, hint: 'Set a number to aim for, and what it counts.' },
    { key: 'A', name: 'Achievable', ok: people(p) > 0, hint: 'Put people on it.' },
    { key: 'R', name: 'Relevant', ok: text(p.why).length > 0, hint: 'Say why it matters.' },
    { key: 'T', name: 'Time-bound', ok: datesOk, hint: p.dueDate ? 'The start is after the due date.' : 'Set a due date.' },
  ];
}

export const smartScore = (p) => smartCheck(p).filter((x) => x.ok).length;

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
    startDate: or(/^\d{4}-\d{2}-\d{2}$/.test(String(form.startDate || '')) ? form.startDate : ''),
  };
}
