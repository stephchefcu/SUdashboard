/**
 * "Your department" — a region's health (phase 2), its weekly reports (phase 3)
 * and its monthly goals (phase 4). Pure ESM, shared like highlights.mjs: the app
 * imports it through src/utils/regionHealth.js, the bot's reminders, summaries
 * and alerts (functions/regionLoopIo.js) with import(). Unit-tested in
 * src/utils/regionHealth.test.js. Keep it free of Node / browser-only APIs.
 *
 * Phase 2 — four signals, each good / weak / bad, and the colour they add up to.
 *
 * The numbers come from the bot (the region doc: memberCount, weekly, last7,
 * lastPostDay, headSince / headSeen — functions/regions.js) and from the
 * department's events tagged with the region. The thresholds are the head's
 * (departments.healthRules), DEFAULT_RULES until they change them.
 *
 * Green: no bad signal, at most one weak. Red: two bad, or the group silent
 * too long. Yellow: in between. Not started: no group, or 0 members. A signal
 * the bot can't tell yet (too new, the head not on Telegram) doesn't count
 * either way, and with fewer than two known signals there's no colour yet.
 */

const list = (v) => (Array.isArray(v) ? v : []);
const DAY = 864e5;

export const tashkentDay = (ms = Date.now()) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const dayOf = (v) => (v ? String(v).slice(0, 10) : null);

/** The head's numbers. Every one can be changed in Your department → Settings. */
export const DEFAULT_RULES = {
  growthGood: 5,   // % growth over 4 weeks that counts as good (below 0 is bad)
  lifeDays: 4,     // good group life: posts on this many of the last 7 days…
  lifeShare: 3,    // …and this % of members posted
  headGood: 7,     // the head of region posted within this many days: good
  headBad: 14,     // no post for this many days: bad (in between: weak)
  silentRed: 14,   // the whole group silent this many days: red, whatever else
  eventsGood: 1,   // work done is good with this many events held in 30 days…
  reportsGood: 3,  // …and this many of the last 4 weekly reports on time (once reports are on)
};
export const RULE_LIMITS = {
  growthGood: [0, 100], lifeDays: [1, 7], lifeShare: [0, 100], headGood: [1, 60], headBad: [2, 90], silentRed: [3, 90],
  eventsGood: [0, 20], reportsGood: [0, 4],
};
export const TRIAL_DAYS = 28;

/** The department's rules: its own numbers where valid, the defaults elsewhere. */
export function rulesOf(dept) {
  const own = dept?.healthRules || {};
  const out = { ...DEFAULT_RULES };
  for (const [k, [lo, hi]] of Object.entries(RULE_LIMITS)) {
    const n = Number(own[k]);
    if (own[k] != null && own[k] !== '' && Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, n));
  }
  if (out.headBad <= out.headGood) out.headBad = out.headGood + 1;
  return out;
}

/**
 * Automatic colours on/off and the trial: off until a lead starts them; for
 * TRIAL_DAYS after that only leads and regional managers see them (everyone
 * else keeps December's), unless a lead opens them early.
 */
export function healthState(dept, now = Date.now()) {
  const h = dept?.health || {};
  const started = Date.parse(h.startedAt || '');
  if (!Number.isFinite(started)) return { started: false, open: false };
  const opened = Date.parse(h.openedAt || '');
  const opensAt = Number.isFinite(opened) ? opened : started + TRIAL_DAYS * DAY;
  return { started: true, startedAt: new Date(started).toISOString(), opensAt: new Date(opensAt).toISOString(), open: now >= opensAt };
}
export const seesHealth = (state, { lead, role }) => !!state?.started && (state.open || !!lead || role === 'manager');

/** Events tagged with the region that were held in the last 30 days (up to today). */
export function eventsHeld(events, regionId, today) {
  const from = addDays(today, -30);
  return list(events).filter((e) => e && e.regionId === regionId && e.date
    && e.date > from && e.date <= today
    && !['cancelled', 'denied', 'proposed', 'pending'].includes(String(e.status || '').toLowerCase()));
}

const sig = (key, label, rating, value) => ({ key, label, rating, value });
const ago = (n) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);

/**
 * The four signals for one region. `rating` is 'good' | 'weak' | 'bad' | null (can't tell yet).
 * `reports` = reportRules(dept) (phase 3), `nowMs` for which weeks are past their due time.
 */
export function signals(region, { rules = DEFAULT_RULES, events = [], today = tashkentDay(), reports = null, nowMs = null } = {}) {
  const r = region || {};
  const out = [];

  // Growth over 4 weeks, from the bot's weekly counts.
  const weekly = list(r.weekly).filter((w) => w && w.week && Number(w.members) > 0).sort((a, b) => a.week.localeCompare(b.week));
  const target = addDays(today, -28);
  const base = [...weekly].reverse().find((w) => w.week <= target);
  const now = Number(r.memberCount);
  if (!base || !Number.isFinite(now) || r.memberCount == null) {
    out.push(sig('growth', 'Growth, 4 weeks', null, 'Needs 4 weeks of the bot’s counts'));
  } else {
    const pct = Math.round(((now - base.members) / base.members) * 1000) / 10;
    const rating = pct >= rules.growthGood ? 'good' : pct < 0 ? 'bad' : 'weak';
    out.push(sig('growth', 'Growth, 4 weeks', rating, `${pct > 0 ? '+' : ''}${pct}% · ${base.members} → ${now}`));
  }

  // Group life over the last 7 days.
  const w = r.last7;
  if (!w) {
    out.push(sig('life', 'Group life, 7 days', null, 'After the first night with the bot'));
  } else if (!(Number(w.messages) > 0)) {
    out.push(sig('life', 'Group life, 7 days', 'bad', 'No posts in 7 days'));
  } else {
    const members = Math.max(1, Number(r.memberCount) || 0);
    const share = (Number(w.posters) || 0) / members * 100;
    const good = (Number(w.activeDays) || 0) >= rules.lifeDays && share >= rules.lifeShare;
    out.push(sig('life', 'Group life, 7 days', good ? 'good' : 'weak',
      `Posts on ${w.activeDays} of 7 days · ${w.posters} ${w.posters === 1 ? 'person' : 'people'} posted`));
  }

  // Head of region present in the group.
  const hid = r.headId ? String(r.headId) : null;
  const seen = hid && r.headSeen?.headId === hid ? r.headSeen.day : null;
  const since = hid && r.headSince?.headId === hid ? r.headSince.day : null;
  if (!hid) {
    out.push(sig('head', 'Head present', 'bad', 'No head of region'));
  } else if (!r.group) {
    out.push(sig('head', 'Head present', null, 'No group connected'));
  } else if (seen) {
    const n = daysBetween(seen, today);
    out.push(sig('head', 'Head present', n <= rules.headGood ? 'good' : n <= rules.headBad ? 'weak' : 'bad', `Last post ${ago(n)}`));
  } else if (r.headTracked === false) {
    out.push(sig('head', 'Head present', null, 'The head isn’t on Telegram with the SU bot, so it can’t tell'));
  } else if (since) {
    const n = daysBetween(since, today);
    out.push(sig('head', 'Head present', n > rules.headBad ? 'bad' : n > rules.headGood ? 'weak' : null,
      n > rules.headGood ? `No post in ${n} days` : 'Not posted yet'));
  } else {
    out.push(sig('head', 'Head present', null, 'After the first night with the bot'));
  }

  // Work done: events held in the region, and (once reports are on) weekly reports on time.
  const held = eventsHeld(events, r.id, today);
  const evText = held.length ? `${held.length} ${held.length === 1 ? 'event' : 'events'} held` : 'No event tagged with it';
  const eventsOk = held.length >= rules.eventsGood;
  const rep = reports && reports.on && hid ? reportsDue(r, reports, nowMs ?? Date.parse(`${today}T12:00:00+05:00`)) : null;
  if (rep && rep.due > 0) {
    const need = Math.ceil((rules.reportsGood * rep.due) / 4);
    const rating = eventsOk && rep.onTime >= need ? 'good' : held.length === 0 && rep.sent === 0 ? 'bad' : 'weak';
    out.push(sig('work', 'Work done, 30 days', rating, `${evText} · ${rep.onTime} of ${rep.due} ${rep.due === 1 ? 'report' : 'reports'} on time`));
  } else {
    out.push(sig('work', 'Work done, 30 days', eventsOk ? 'good' : 'weak', evText));
  }

  return out;
}

/** Days the whole group has been silent (since its last post, or since it was connected), or null. */
export function silentDays(region, today = tashkentDay()) {
  const r = region || {};
  if (!r.group) return null;
  const last = dayOf(r.lastPostDay) || dayOf(r.group.linkedAt);
  return last ? Math.max(0, daysBetween(last, today)) : null;
}

/** The colour the signals add up to: { key: 'G'|'Y'|'R'|'N'|null, why }. */
export function autoColour(region, sigs, { rules = DEFAULT_RULES, today = tashkentDay() } = {}) {
  const r = region || {};
  if (!r.group || (r.memberCount != null && Number(r.memberCount) === 0)) {
    return { key: 'N', why: r.group ? 'The group has no members' : 'No community group connected' };
  }
  const silent = silentDays(r, today);
  if (silent != null && silent >= rules.silentRed) return { key: 'R', why: `The group has been silent ${silent} days` };
  const known = list(sigs).filter((s) => s.rating);
  const bad = known.filter((s) => s.rating === 'bad');
  const weak = known.filter((s) => s.rating === 'weak');
  if (bad.length >= 2) return { key: 'R', why: `Two bad signals: ${bad.map((s) => s.label.split(',')[0].toLowerCase()).join(' and ')}` };
  if (known.length < 2) return { key: null, why: 'Not enough from the bot yet' };
  if (bad.length === 0 && weak.length <= 1) return { key: 'G', why: weak.length ? 'No bad signals, one weak' : 'Every signal good' };
  return { key: 'Y', why: bad.length ? `One bad signal: ${bad[0].label.split(',')[0].toLowerCase()}` : `${weak.length} weak signals` };
}

/** An override that still applies: { colour, until, at, by } or null. */
export function activeOverride(region, now = Date.now()) {
  const o = region?.override;
  if (!o || !['G', 'Y', 'R'].includes(o.colour)) return null;
  const until = o.until?.toMillis ? o.until.toMillis() : Date.parse(o.until || '');
  return Number.isFinite(until) && until > now ? { ...o, untilMs: until } : null;
}

/** An override lasts to the end of the month (Tashkent): the 1st of next month, 00:00 there. */
export function overrideUntil(now = Date.now()) {
  const [y, m] = tashkentDay(now).split('-').map(Number);
  const next = m === 12 ? [y + 1, 1] : [y, m + 1];
  return new Date(Date.UTC(next[0], next[1] - 1, 1) - 5 * 3600e3);
}

/**
 * Everything the screens need about one region's colour, for one viewer:
 * { key, source: 'override'|'auto'|'december'|'none', auto, signals, override }.
 * `seen` = whether this viewer sees automatic colours (seesHealth).
 */
export function regionHealth(region, { dept, events = [], seen = false, now = Date.now() } = {}) {
  const state = healthState(dept, now);
  const dec = region?.december?.colour;
  const december = ['G', 'Y', 'R', 'N'].includes(dec) ? { key: dec, source: 'december' } : null;
  if (!state.started || !seen) {
    if (december) return december;
    if (!region?.group && !(Number(region?.memberCount) > 0)) return { key: 'N', source: 'none' };
    return null;
  }
  const today = tashkentDay(now);
  const rules = rulesOf(dept);
  const sigs = signals(region, { rules, events, today, reports: reportRules(dept), nowMs: now });
  const auto = autoColour(region, sigs, { rules, today });
  const override = activeOverride(region, now);
  const base = { auto, signals: sigs, override, silent: silentDays(region, today) };
  if (override) return { ...base, key: override.colour, source: 'override' };
  if (auto.key) return { ...base, key: auto.key, source: 'auto' };
  return { ...base, key: null, source: 'auto' };
}

/**
 * Who may set a region's colour by hand and read its notes: its regional
 * manager, the head, deputies and admins — never the head of that region
 * (the rules say the same: canSteerRegion in firestore.rules).
 */
export function canSteer(region, me, lead) {
  const ids = [me?.id, me?.uid].filter(Boolean).map(String);
  if (region?.headId && ids.includes(String(region.headId))) return false;
  return !!lead || (!!region?.managerId && ids.includes(String(region.managerId)));
}

/* ---------- Phase 3: weekly reports ---------- */

/**
 * A region's weekly report lives in regions/{id}/reports/{week} (week = its
 * Monday, Tashkent). The head of region writes and sends it; the region's
 * manager (or a lead, or an admin) approves it or asks for changes. The
 * questions, the due day and the bot's reminder are the department's
 * (departments.reports, written by leads); a lead starts them (startedAt), so
 * weeks before that never count as missing.
 */
export const MAX_QUESTIONS = 8;
export const DEFAULT_QUESTIONS = [
  { id: 'what', text: 'What happened', required: true },
  { id: 'problems', text: 'Problems and requests', required: false },
  { id: 'plan', text: 'Plan for next week', required: true },
];
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const REPORT_WEEKS_KEPT = 8;

/** Monday (YYYY-MM-DD) of the week holding `day`. */
export function mondayOf(day) {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}
/** Milliseconds from a Firestore Timestamp, a number, a Date or an ISO string; NaN when none. */
export const toMs = (v) => {
  if (v == null) return NaN;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'object' && Number.isFinite(v.seconds)) return v.seconds * 1000;
  return Date.parse(v);
};
const int = (v, lo, hi, dflt) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : dflt; };

/** The department's report settings, defaults filled in. `on` once a lead has started them. */
export function reportRules(dept) {
  const r = dept?.reports || {};
  const started = toMs(r.startedAt);
  const qs = list(r.questions).filter((q) => q && q.id && String(q.text || '').trim()).slice(0, MAX_QUESTIONS)
    .map((q) => ({ id: String(q.id), text: String(q.text).trim().slice(0, 120), required: q.required === true }));
  return {
    on: Number.isFinite(started),
    startedAt: Number.isFinite(started) ? new Date(started).toISOString() : null,
    startWeek: Number.isFinite(started) ? mondayOf(tashkentDay(started)) : null,
    dueDay: int(r.dueDay, 1, 7, 5),          // 1 = Monday … 7 = Sunday; Friday
    remindDay: int(r.remindDay, 1, 7, 4),    // Thursday…
    remindHour: int(r.remindHour, 8, 20, 12), // …at 12:00
    questions: qs.length ? qs : DEFAULT_QUESTIONS,
  };
}

/** The moment a week's report is due: the end of its due day in Tashkent. */
export const weekDue = (week, dueDay = 5) => Date.parse(`${addDays(week, dueDay - 1)}T23:59:59.999+05:00`);
export const SENT = ['sent', 'approved', 'changes'];

/**
 * One week's report as the screens show it: { key, onTime, late }.
 * key: approved | sent (waiting for review) | changes | draft | missing (due
 * passed, nothing sent) | open (not due yet) | noHead | before (reports weren't on yet).
 */
export function reportStatus(report, { week, rules, hasHead = true, now = Date.now() }) {
  const due = weekDue(week, rules?.dueDay);
  if (!rules?.on || week < rules.startWeek) return { key: 'before', onTime: false, late: false };
  const st = report?.status;
  if (SENT.includes(st)) {
    const first = toMs(report.firstSentAt ?? report.sentAt);
    const onTime = !Number.isFinite(first) || first <= due; // a pending server time is "now": on time if due hasn't passed
    return { key: st, onTime: Number.isFinite(first) ? onTime : now <= due, late: Number.isFinite(first) ? !onTime : now > due };
  }
  if (!hasHead) return { key: 'noHead', onTime: false, late: false };
  if (now > due) return { key: 'missing', onTime: false, late: true, draft: st === 'draft' };
  return { key: st === 'draft' ? 'draft' : 'open', onTime: false, late: false };
}
export const REPORT_LABEL = {
  approved: { label: 'Approved', tone: 'success' },
  sent: { label: 'Waiting for review', tone: 'info' },
  changes: { label: 'Changes asked', tone: 'warning' },
  draft: { label: 'Draft', tone: 'neutral' },
  missing: { label: 'Missing', tone: 'danger' },
  open: { label: 'Not due yet', tone: 'neutral' },
  noHead: { label: 'No head', tone: 'neutral' },
  before: { label: '—', tone: 'neutral' },
};

/**
 * What the region doc keeps (reportWeeks, written by the server so every
 * member's map can use it): the last weeks since reports started, each
 * { week, sent, onTime, status } — only weeks whose due time has passed or
 * that already have a report sent.
 */
export function summariseReports(reports, { rules, now = Date.now() }) {
  if (!rules?.on) return [];
  const byWeek = new Map(list(reports).filter((x) => x && x.week).map((x) => [x.week, x]));
  const thisWeek = mondayOf(tashkentDay(now));
  const out = [];
  for (let i = REPORT_WEEKS_KEPT - 1; i >= 0; i -= 1) {
    const week = addDays(thisWeek, -7 * i);
    if (week < rules.startWeek) continue;
    const rep = byWeek.get(week);
    const sent = !!rep && SENT.includes(rep.status);
    if (!sent && now <= weekDue(week, rules.dueDay)) continue;
    const st = reportStatus(rep, { week, rules, now });
    out.push({ week, sent, onTime: sent && st.onTime, status: sent ? rep.status : 'missing' });
  }
  return out;
}

/** The last 4 weeks past their due time (from region.reportWeeks): { due, sent, onTime }. */
export function reportsDue(region, rules, now = Date.now()) {
  const weeks = list(region?.reportWeeks)
    .filter((w) => w && w.week && w.week >= (rules?.startWeek || '') && weekDue(w.week, rules?.dueDay) < now)
    .sort((a, b) => a.week.localeCompare(b.week)).slice(-4);
  return { due: weeks.length, sent: weeks.filter((w) => w.sent).length, onTime: weeks.filter((w) => w.onTime).length };
}

/**
 * What a head of region still has to do, oldest first: { week, due, key } with
 * key 'changes' (sent back, any kept week) | 'missing' (overdue) | 'draft' |
 * 'open'. Only last week's and this week's unsent reports — older ones are
 * history. `reports` = the region's reports when the caller may read them;
 * without them the server's summary (region.reportWeeks: no drafts). A head
 * isn't asked for a week that was due before they took over (headSince).
 */
export function reportTodos(region, { rules, reports = null, now = Date.now() } = {}) {
  if (!rules?.on || !region?.headId) return [];
  const today = tashkentDay(now);
  const byWeek = new Map(list(reports || region.reportWeeks).filter((x) => x && x.week).map((x) => [x.week, x]));
  const since = !region.headSince ? null : String(region.headSince.headId) === String(region.headId) ? region.headSince.day : today;
  const out = [];
  for (let i = REPORT_WEEKS_KEPT - 1; i >= 0; i -= 1) {
    const week = addDays(mondayOf(today), -7 * i);
    if (week < rules.startWeek) continue;
    const due = addDays(week, rules.dueDay - 1);
    const { key } = reportStatus(byWeek.get(week), { week, rules, now });
    if (key === 'changes') out.push({ week, due, key });
    else if (i <= 1 && ['missing', 'draft', 'open'].includes(key) && !(since && due < since)) out.push({ week, due, key });
  }
  return out;
}
/** Weeks whose report waits for a reviewer, oldest first. */
export const weeksToReview = (region, reports = null) => list(reports || region?.reportWeeks)
  .filter((x) => x && x.week && x.status === 'sent').map((x) => x.week).sort();

/** Events tagged with the region and held in the week starting `week` (up to today). */
export function eventsOfWeek(events, regionId, week, today = tashkentDay()) {
  const end = addDays(week, 6);
  return list(events).filter((e) => e && e.regionId === regionId && e.date && e.date >= week && e.date <= end && e.date <= today
    && !['cancelled', 'denied', 'proposed', 'pending'].includes(String(e.status || '').toLowerCase()));
}

/* ---------- Phase 4: monthly goals and the month's best head of region ---------- */

export const monthOf = (day) => String(day).slice(0, 7);
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
const daysIn = (month) => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

/** The goal for a month: region.goals[YYYY-MM] (members by the month's end), or null. */
export function goalOf(region, month) {
  const g = Number(region?.goals?.[month]);
  return Number.isFinite(g) && g > 0 ? Math.round(g) : null;
}

/** A month's members: { start, end } from the bot's region.monthly, or null. */
export function monthCounts(region, month) {
  const m = list(region?.monthly).find((x) => x && x.month === month);
  if (!m || !Number.isFinite(Number(m.start)) || !Number.isFinite(Number(m.end))) return null;
  return { start: Number(m.start), end: Number(m.end) };
}

/**
 * How a region is doing against its goal this month:
 * { goal, start, end, joined, progress (0…1), status } — status: reached |
 * onTrack | behind | noGoal | noData. "On track" = as far along as the month is.
 */
export function goalProgress(region, month, today = tashkentDay()) {
  const goal = goalOf(region, month);
  const c = monthCounts(region, month);
  const base = { goal, start: c?.start ?? null, end: c?.end ?? null, joined: c ? c.end - c.start : null };
  if (!goal) return { ...base, progress: null, status: c ? 'noGoal' : 'noData' };
  if (!c) return { ...base, progress: null, status: 'noData' };
  const progress = c.end >= goal ? 1 : goal <= c.start ? c.end / goal : Math.max(0, (c.end - c.start) / (goal - c.start));
  if (c.end >= goal) return { ...base, progress: 1, status: 'reached' };
  const cur = monthOf(today);
  const elapsed = month < cur ? 1 : month > cur ? 0 : Number(today.slice(8, 10)) / daysIn(month);
  return { ...base, progress, status: month < cur ? 'behind' : progress >= elapsed - 0.05 ? 'onTrack' : 'behind' };
}
export const GOAL_LABEL = {
  reached: { label: 'Goal reached', tone: 'success' },
  onTrack: { label: 'On track', tone: 'info' },
  behind: { label: 'Behind', tone: 'warning' },
  noGoal: { label: 'No goal', tone: 'neutral' },
  noData: { label: 'Not counted yet', tone: 'neutral' },
};

/** Weekly reports whose week starts in `month`, past their due time: { due, onTime }. */
export function reportsInMonth(region, month, rules, now = Date.now()) {
  if (!rules?.on) return null;
  const weeks = list(region?.reportWeeks).filter((w) => w && w.week && monthOf(w.week) === month && weekDue(w.week, rules.dueDay) < now);
  return weeks.length ? { due: weeks.length, onTime: weeks.filter((w) => w.onTime).length } : null;
}

/** Events tagged with the region, held in `month` (up to today). */
export const eventsInMonth = (events, regionId, month, today = tashkentDay()) => list(events).filter((e) => e && e.regionId === regionId
  && e.date && monthOf(e.date) === month && e.date <= today
  && !['cancelled', 'denied', 'proposed', 'pending'].includes(String(e.status || '').toLowerCase()));

export const SCORE_PARTS = { goal: 40, reports: 35, events: 25 };

/**
 * A head of region's score for a month, out of 100 — the "best head of the
 * month". Three parts, each counted only when it can be: the goal (members by
 * the month's end; with no goal, growth, 10% = full), weekly reports on time,
 * events held (2 = full). The parts known are scaled up to 100. Null without a
 * head of region or with nothing to score.
 */
export function headScore(region, { month, events = [], reports = null, now = Date.now() }) {
  if (!region?.headId) return null;
  const today = tashkentDay(now);
  const parts = {};
  const c = monthCounts(region, month);
  const goal = goalOf(region, month);
  if (c) {
    const gp = goalProgress(region, month, today);
    const growthPct = (c.end - c.start) / Math.max(1, c.start);
    parts.goal = goal ? gp.progress : Math.max(0, Math.min(1, growthPct / 0.1));
  }
  const rep = reportsInMonth(region, month, reports, now);
  if (rep) parts.reports = rep.onTime / rep.due;
  const held = eventsInMonth(events, region.id, month, today).length;
  parts.events = Math.min(1, held / 2);
  const max = Object.keys(parts).reduce((s, k) => s + SCORE_PARTS[k], 0);
  const got = Object.entries(parts).reduce((s, [k, v]) => s + SCORE_PARTS[k] * v, 0);
  if (!max) return null;
  return {
    regionId: region.id, headId: String(region.headId), score: Math.round((got / max) * 100),
    parts, joined: c ? c.end - c.start : null, goal, reports: rep, events: held,
  };
}

/** Every head of region's score for the month, best first (ties: more joined, then name). */
export function bestHeads(regions, opts) {
  return list(regions).map((r) => { const s = headScore(r, opts); return s && { ...s, name: r.name }; })
    .filter(Boolean)
    .sort((a, b) => (b.score - a.score) || ((b.joined ?? 0) - (a.joined ?? 0)) || String(a.name).localeCompare(String(b.name)));
}
