// Monthly highlights — last month at a glance: new members, projects finished,
// events held, most thanked, busiest department. Pure ESM shared by the
// dashboard card (src/) and the Telegram post on the 1st (functions/, loaded
// with a dynamic import() from CommonJS). Months are Tashkent months.

const tk = (ms) => new Date(ms + 5 * 3600e3);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const lc = (s) => String(s || '').toLowerCase();
const active = (m) => m && lc(m.status) !== 'archived';

/** The month before the Tashkent month containing `now`: { year, month, key, label }. */
export function previousMonth(now = Date.now()) {
  const t = tk(now);
  let year = t.getUTCFullYear();
  let month = t.getUTCMonth(); // 0-based this month = 1-based last month
  if (month === 0) { month = 12; year -= 1; }
  return { year, month, key: `${year}-${String(month).padStart(2, '0')}`, label: `${MONTHS[month - 1]} ${year}` };
}

/** Milliseconds from a number, ISO string, Date or Firestore Timestamp; else NaN. */
export function toMs(v) {
  if (v == null || v === '') return NaN;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
  return Date.parse(String(v));
}

/** 'YYYY-MM' (Tashkent) of a timestamp, or of a plain 'YYYY-MM-DD' date string. */
function monthKey(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v.slice(0, 7);
  const ms = toMs(v);
  return Number.isNaN(ms) ? '' : tk(ms).toISOString().slice(0, 7);
}

const ids = (list) => (Array.isArray(list) ? list.map(String) : []);

/**
 * Highlights for `month` (default: last month) from data both sides can read.
 * Returns { month, newMembers, projectsFinished, eventsHeld, mostThanked:
 * { members, count }, busiestDepartment: { name, score } | null, empty }.
 * Only active members are named; a department scores one point per project
 * finished or event held that its members took part in, plus each thanks
 * its members received.
 */
export function monthlyHighlights({ members = [], projects = [], events = [], kudos = [] } = {}, now = Date.now(), month = previousMonth(now)) {
  const key = month.key;
  const byId = new Map(members.filter(active).map((m) => [String(m.id), m]));

  const newMembers = members.filter((m) => active(m) && String(m.joinDate || '').slice(0, 7) === key)
    .sort((a, b) => String(a.joinDate).localeCompare(String(b.joinDate)) || String(a.name || '').localeCompare(String(b.name || '')));
  const projectsFinished = projects.filter((p) => ['done', 'archived'].includes(lc(p.status)) && monthKey(p.completedAt) === key);
  const eventsHeld = events.filter((e) => !['proposed', 'denied', 'cancelled'].includes(lc(e.status || 'upcoming'))
    && typeof e.date === 'string' && e.date.slice(0, 7) === key);
  const thanks = kudos.filter((k) => monthKey(k.createdAt) === key && byId.has(String(k.to)));

  const counts = new Map();
  thanks.forEach((k) => counts.set(String(k.to), (counts.get(String(k.to)) || 0) + 1));
  const top = Math.max(0, ...counts.values());
  const mostThanked = {
    count: top,
    members: top > 0 ? [...counts].filter(([, n]) => n === top).map(([id]) => byId.get(id))
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))) : [],
  };

  const score = new Map();
  const bump = (depts) => depts.forEach((d) => score.set(d, (score.get(d) || 0) + 1));
  const deptsOf = (uids) => [...new Set(uids.map((u) => byId.get(u)?.department).filter(Boolean))];
  projectsFinished.forEach((p) => bump(deptsOf(ids(p.assignedMembers))));
  eventsHeld.forEach((e) => bump(deptsOf([...ids(e.going), ...(e.organizer ? [String(e.organizer)] : [])])));
  thanks.forEach((k) => bump(deptsOf([String(k.to)])));
  let busiestDepartment = null;
  [...score].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 1)
    .forEach(([name, s]) => { busiestDepartment = { name, score: s }; });

  const empty = !newMembers.length && !projectsFinished.length && !eventsHeld.length && !thanks.length;
  return { month, newMembers, projectsFinished, eventsHeld, mostThanked, busiestDepartment, empty };
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const names = (list, max = 5) => {
  const shown = list.slice(0, max).map((m) => esc(m.name || 'a teammate'));
  return list.length > max ? `${shown.join(', ')} and ${list.length - max} more` : shown.join(', ');
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Telegram HTML for the post on the 1st (allowed tags only: <b>). */
export function highlightsText(h, siteUrl = '') {
  const lines = [`✨ <b>SU highlights — ${esc(h.month.label)}</b>`, ''];
  if (h.newMembers.length) lines.push(`👋 ${plural(h.newMembers.length, 'new member')}: ${names(h.newMembers)}`);
  if (h.projectsFinished.length) lines.push(`✅ ${plural(h.projectsFinished.length, 'project')} finished: ${names(h.projectsFinished.map((p) => ({ name: p.title })), 4)}`);
  if (h.eventsHeld.length) lines.push(`📅 ${plural(h.eventsHeld.length, 'event')} held: ${names(h.eventsHeld.map((e) => ({ name: e.title })), 4)}`);
  if (h.mostThanked.count) lines.push(`🙏 Most thanked: <b>${names(h.mostThanked.members, 3)}</b> (${plural(h.mostThanked.count, 'thanks', 'thanks')})`);
  if (h.busiestDepartment) lines.push(`🏆 Busiest department: <b>${esc(h.busiestDepartment.name)}</b>`);
  if (siteUrl) lines.push('', `Thanks for a great month! ${siteUrl}/app`);
  return lines.join('\n');
}
