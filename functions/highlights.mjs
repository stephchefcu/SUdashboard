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

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

/**
 * A finished project's SMART target, when it was reached: "22 of 20 stalls",
 * else '' (no target, no result, or short of it). Same numbers as resultOf in
 * src/utils/smart.js (a test compares them).
 */
export function targetHitText(p = {}) {
  const actual = num(p.actualValue);
  const target = num(p.targetValue);
  if (actual === null || target === null || target <= 0 || actual < target) return '';
  const unit = typeof p.targetUnit === 'string' ? p.targetUnit.trim() : '';
  const f = (n) => n.toLocaleString('en-GB');
  return `${f(actual)} of ${f(target)}${unit ? ` ${unit}` : ''}`;
}

/**
 * Highlights for `month` (default: last month) from data both sides can read.
 * Returns { month, newMembers, projectsFinished, targetsHit: [{ project, text }],
 * eventsHeld, mostThanked: { members, count }, busiestDepartment: { name, score }
 * | null, empty }.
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
  const targetsHit = projectsFinished.map((p) => ({ project: p, text: targetHitText(p) })).filter((x) => x.text);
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
  return { month, newMembers, projectsFinished, targetsHit, eventsHeld, mostThanked, busiestDepartment, empty };
}

const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// The Telegram post's words, per member language (members.lang). Kept here, not in
// functions/i18n.js, because this module is shared with the dashboard (ESM).
const WORDS = {
  en: {
    title: 'SU highlights', more: '{list} and {n} more',
    members: (n) => `${n} new member${n === 1 ? '' : 's'}`, projects: (n) => `${n} project${n === 1 ? '' : 's'} finished`,
    events: (n) => `${n} event${n === 1 ? '' : 's'} held`, hit: 'Targets hit', thanked: 'Most thanked', thanks: (n) => `${n} thanks`,
    busiest: 'Busiest department', end: 'Thanks for a great month!',
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  },
  uz: {
    title: 'SU yutuqlari', more: '{list} va yana {n} ta',
    members: (n) => `${n} ta yangi a’zo`, projects: (n) => `${n} ta loyiha yakunlandi`,
    events: (n) => `${n} ta tadbir o‘tkazildi`, hit: 'Maqsadga erishildi', thanked: 'Eng ko‘p rahmat olgan', thanks: (n) => `${n} ta rahmat`,
    busiest: 'Eng faol bo‘lim', end: 'Ajoyib oy uchun rahmat!',
    months: ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'],
  },
  ru: {
    title: 'Итоги SU', more: '{list} и ещё {n}',
    members: (n) => `Новые участники (${n})`, projects: (n) => `Завершённые проекты (${n})`,
    events: (n) => `Прошедшие мероприятия (${n})`, hit: 'Цели достигнуты', thanked: 'Больше всего благодарностей', thanks: (n) => `${n}`,
    busiest: 'Самый активный отдел', end: 'Спасибо за отличный месяц!',
    months: ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'],
  },
};

/** Telegram HTML for the post on the 1st (allowed tags only: <b>), in `lang` (en | uz | ru). */
export function highlightsText(h, siteUrl = '', lang = 'en') {
  const W = WORDS[lang] || WORDS.en;
  const names = (list, max = 5) => {
    const shown = list.slice(0, max).map((m) => esc(m.name || '—')).join(', ');
    return list.length > max ? W.more.replace('{list}', shown).replace('{n}', list.length - max) : shown;
  };
  const month = h.month.month ? `${W.months[h.month.month - 1]} ${h.month.year}` : h.month.label;
  const lines = [`✨ <b>${W.title} — ${esc(month)}</b>`, ''];
  if (h.newMembers.length) lines.push(`👋 ${W.members(h.newMembers.length)}: ${names(h.newMembers)}`);
  if (h.projectsFinished.length) lines.push(`✅ ${W.projects(h.projectsFinished.length)}: ${names(h.projectsFinished.map((p) => ({ name: p.title })), 4)}`);
  if (h.targetsHit?.length) lines.push(`🎯 ${W.hit}: ${h.targetsHit.slice(0, 3).map((x) => `${esc(x.project.title)} (${esc(x.text)})`).join(', ')}`);
  if (h.eventsHeld.length) lines.push(`📅 ${W.events(h.eventsHeld.length)}: ${names(h.eventsHeld.map((e) => ({ name: e.title })), 4)}`);
  if (h.mostThanked.count) lines.push(`🙏 ${W.thanked}: <b>${names(h.mostThanked.members, 3)}</b> (${W.thanks(h.mostThanked.count)})`);
  if (h.busiestDepartment) lines.push(`🏆 ${W.busiest}: <b>${esc(h.busiestDepartment.name)}</b>`);
  if (siteUrl) lines.push('', `${W.end} ${siteUrl}/app`);
  return lines.join('\n');
}
