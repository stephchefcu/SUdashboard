// "Your department" work for the dashboard's Needs you: a head of region's
// weekly report, and reports waiting for whoever reviews them. Pure; built from
// the region docs alone (region.reportWeeks), so it costs no report reads.

import { canSteer, reportRules, reportTodos, weeksToReview, tashkentDay, addDays } from './regionHealth';
import { isDeptHead, isDeputy, isRegionHead, weekLabel } from './regions';
import { dueLabel } from './needsYou';

const BASE = '/app/your-department';
const SOON_DAYS = 3;
const reportLink = (id, week) => `${BASE}/${encodeURIComponent(id)}?report=${week}`;

/**
 * Who a region's report waits for — the same people the bot tells: its
 * regional manager, or the department's head and deputies when it has none
 * (or the manager is a former member, or is that region's own head).
 */
export function reviewsRegion(region, dept, user, memberOf) {
  if (!canSteer(region, user, true)) return false;
  if (canSteer(region, user, false)) return true;
  const manager = region.managerId ? memberOf(region.managerId) : null;
  const managed = !!manager && String(manager.status || '').toLowerCase() !== 'archived' && !isRegionHead(region, manager);
  return !managed && (isDeptHead(dept, user) || isDeputy(dept, user));
}

/** Rows in needsYou()'s shape. `memberOf(id)` finds a member by doc id or uid. */
export function regionNeeds({ user, dept, regions, memberOf = () => null, now = Date.now() }) {
  const rules = reportRules(dept);
  if (!user?.id || !rules.on || !Array.isArray(regions)) return [];
  const today = tashkentDay(now);
  const out = [];
  const row = (r) => out.push({ kind: 'region', action: 'open', ...r });

  regions.filter((r) => isRegionHead(r, user)).forEach((r) => {
    reportTodos(r, { rules, now }).forEach((t) => {
      if (t.key !== 'changes' && t.due > addDays(today, SOON_DAYS)) return;
      const base = { key: `region-report-${r.id}-${t.week}`, sort: t.due, to: reportLink(r.id, t.week) };
      if (t.key === 'changes') row({ ...base, tone: 'warning', rank: 2, title: `Fix your ${r.name} report`, detail: `Changes asked · ${weekLabel(t.week)}` });
      else {
        const late = t.due < today;
        row({ ...base, tone: late ? 'danger' : t.due === today ? 'warning' : 'neutral', rank: late ? 0 : t.due === today ? 1 : 3,
          title: `Send your ${r.name} report`, detail: `${dueLabel(t.due, today)} · ${weekLabel(t.week)}` });
      }
    });
  });

  const waiting = regions.filter((r) => reviewsRegion(r, dept, user, memberOf))
    .flatMap((r) => weeksToReview(r).map((week) => ({ r, week })));
  if (waiting.length === 1) {
    const [{ r, week }] = waiting;
    row({ key: 'region-reviews', tone: 'warning', rank: 2, sort: week, title: `Review the ${r.name} report`, detail: `Waiting for you · ${weekLabel(week)}`, to: reportLink(r.id, week) });
  } else if (waiting.length) {
    row({ key: 'region-reviews', tone: 'warning', rank: 2, sort: waiting.map((w) => w.week).sort()[0], title: `${waiting.length} weekly reports to review`,
      detail: [...new Set(waiting.map((w) => w.r.name))].join(', '), to: `${BASE}?tab=reports` });
  }
  return out;
}
