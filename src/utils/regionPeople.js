// "Your department" → People: how each person is doing, for whoever they answer
// to. The head and deputies see the regional managers (and their heads of
// region); a regional manager sees their own heads of region; a head of region
// sees themselves. Pure, unit-tested; built from what the regions already
// hold (the bot's counts, weekly reports, goals, tagged events) — no new data.

import {
  addDays, daysBetween, eventsHeld, goalProgress, monthOf, reportTodos, rulesOf, signals, summariseReports, tashkentDay, toMs, weeksToReview,
} from './regionHealth';
import { isRegionHead } from './regions';

const list = (v) => (Array.isArray(v) ? v : []);
const here = (m) => !!m && String(m.status || '').toLowerCase() !== 'archived';

/** A review left this many days counts as slow. */
export const REVIEW_SLOW_DAYS = 3;
/** Below this share of reports on time, someone is worth a look. */
const ON_TIME_OK = 0.75;

export const LEVELS = {
  danger: { label: 'Needs attention', tone: 'danger', order: 0 },
  warning: { label: 'Keep an eye on', tone: 'warning', order: 1 },
  success: { label: 'Doing well', tone: 'success', order: 2 },
  none: { label: 'Too early to say', tone: 'neutral', order: 3 },
};

/** The weeks a head of region answers for: { week, state: onTime | late | missing }. Not those due before they took over. */
export function headWeeks(region, { rules, reports = null, now = Date.now() }) {
  if (!rules?.on || !region?.headId) return [];
  const since = !region.headSince ? null : String(region.headSince.headId) === String(region.headId) ? region.headSince.day : tashkentDay(now);
  return list(reports ? summariseReports(reports, { rules, now }) : region.reportWeeks)
    .filter((w) => w && w.week && w.week >= rules.startWeek && !(since && addDays(w.week, rules.dueDay - 1) < since))
    .map((w) => ({ week: w.week, state: !w.sent ? 'missing' : w.onTime ? 'onTime' : 'late' }))
    .sort((a, b) => a.week.localeCompare(b.week));
}

/** One head of region in one region. `why` = what puts them on the list, worst first. */
export function headStats(region, { dept, rules, events = [], reports = null, now = Date.now() }) {
  const today = tashkentDay(now);
  const weeks = headWeeks(region, { rules, reports, now });
  const onTime = weeks.filter((w) => w.state === 'onTime').length;
  const owed = reportTodos(region, { rules, reports, now }).filter((t) => t.key === 'missing' || t.key === 'changes');
  const posting = signals(region, { rules: rulesOf(dept), events, today }).find((s) => s.key === 'head');
  const goal = goalProgress(region, monthOf(today), today);
  const held = eventsHeld(events, region.id, today).length;
  const bad = [];
  const weak = [];
  if (owed.some((t) => t.key === 'missing')) bad.push('Report overdue');
  if (posting.rating === 'bad') bad.push('Quiet in the group');
  if (owed.some((t) => t.key === 'changes')) weak.push('Report to fix');
  if (weeks.length > 1 && onTime / weeks.length < ON_TIME_OK) weak.push('Reports often late');
  if (posting.rating === 'weak') weak.push('Posting less');
  if (goal.status === 'behind') weak.push('Behind on the goal');
  const known = weeks.length > 0 || !!posting.rating || ['reached', 'onTrack', 'behind'].includes(goal.status);
  return {
    region, headId: String(region.headId), weeks, onTime, due: weeks.length, owed, posting, goal, events: held,
    why: [...bad, ...weak], level: bad.length ? 'danger' : weak.length ? 'warning' : known ? 'success' : 'none',
  };
}

const worstFirst = (name) => (a, b) => (LEVELS[a.level].order - LEVELS[b.level].order) || (b.why.length - a.why.length) || String(name(a)).localeCompare(String(name(b)));

/** One regional manager over their regions; `member` null = the regions nobody manages. */
export function managerStats(member, regions, { colourOf = () => null, memberOf = () => null, reports = null, now = Date.now(), ...opts }) {
  const heads = [];
  const vacant = [];
  for (const r of list(regions)) {
    if (r.headId && here(memberOf(r.headId))) heads.push(headStats(r, { ...opts, now, reports: reports?.[r.id] || null }));
    else vacant.push(r);
  }
  heads.sort(worstFirst((h) => h.region.name));
  const colours = { G: 0, Y: 0, R: 0, N: 0 };
  list(regions).forEach((r) => { const c = colourOf(r); if (c && colours[c.key] != null) colours[c.key] += 1; });
  // Reports waiting for this manager — not for a region they head themselves (that goes to the leads).
  const waiting = [];
  let waitedDays = 0;
  for (const r of member ? list(regions) : []) {
    if (isRegionHead(r, member)) continue;
    const own = reports?.[r.id] || null;
    for (const week of weeksToReview(r, own)) {
      waiting.push({ region: r, week });
      const at = toMs(list(own).find((x) => x.week === week)?.sentAt);
      if (Number.isFinite(at)) waitedDays = Math.max(waitedDays, daysBetween(tashkentDay(at), tashkentDay(now)));
    }
  }
  const due = heads.reduce((n, h) => n + h.due, 0);
  const onTime = heads.reduce((n, h) => n + h.onTime, 0);
  const behind = heads.filter((h) => h.level === 'danger').length;
  const bad = [];
  const weak = [];
  if (waitedDays >= REVIEW_SLOW_DAYS) bad.push(`A report has waited ${waitedDays} days for review`);
  if (list(regions).length && colours.R * 2 >= list(regions).length) bad.push('Half or more of the regions are red');
  else if (colours.R) weak.push(`${colours.R} red`);
  if (behind) weak.push(`${behind} ${behind === 1 ? 'head needs' : 'heads need'} attention`);
  if (vacant.length) weak.push(`${vacant.length} without a head`);
  if (due > 1 && onTime / due < ON_TIME_OK) weak.push('Reports often late');
  const known = due > 0 || colours.G + colours.Y + colours.R > 0;
  return {
    member, regions: list(regions), heads, vacant, colours, waiting, waitedDays, due, onTime, why: [...bad, ...weak],
    level: bad.length ? 'danger' : weak.length ? 'warning' : known ? 'success' : 'none',
  };
}

/** Every regional manager, worst first; then the regions with no manager (or a former member), if any. */
export function managersOf(regions, opts) {
  const byManager = new Map();
  const none = [];
  for (const r of list(regions)) {
    const m = r.managerId ? opts.memberOf(r.managerId) : null;
    if (!here(m)) { none.push(r); continue; }
    if (!byManager.has(m.id)) byManager.set(m.id, { member: m, regions: [] });
    byManager.get(m.id).regions.push(r);
  }
  const rows = [...byManager.values()].map((x) => managerStats(x.member, x.regions, opts)).sort(worstFirst((x) => x.member.name));
  return none.length ? [...rows, managerStats(null, none, opts)] : rows;
}
