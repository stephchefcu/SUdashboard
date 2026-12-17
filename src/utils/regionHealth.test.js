import { describe, it, expect } from 'vitest';
import {
  DEFAULT_RULES, rulesOf, healthState, seesHealth, signals, autoColour, silentDays, activeOverride,
  overrideUntil, regionHealth, canSteer, eventsHeld, tashkentDay, TRIAL_DAYS,
} from './regionHealth';

const today = '2026-12-17';
const now = Date.parse('2026-12-17T07:00:00Z'); // 12:00 in Tashkent
const healthy = {
  id: 'and', headId: 'h1', memberCount: 210, group: { title: 'Andijan', linkedAt: '2026-10-01T00:00:00Z' },
  weekly: [{ week: '2026-11-09', members: 180 }, { week: '2026-11-16', members: 190 }, { week: '2026-12-14', members: 210 }],
  last7: { messages: 40, posters: 12, activeDays: 6 }, lastPostDay: '2026-12-16',
  headSince: { headId: 'h1', day: '2026-10-02' }, headSeen: { headId: 'h1', day: '2026-12-15' }, headTracked: true,
};
const rating = (sigs, key) => sigs.find((s) => s.key === key).rating;

describe('rules', () => {
  it('defaults, the head\'s own numbers, limits', () => {
    expect(rulesOf({})).toEqual(DEFAULT_RULES);
    expect(rulesOf({ healthRules: { growthGood: 10, lifeDays: 99, headGood: 'x' } })).toMatchObject({ growthGood: 10, lifeDays: 7, headGood: 7 });
    expect(rulesOf({ healthRules: { headGood: 20, headBad: 10 } }).headBad).toBe(21);
  });
});

describe('the four signals', () => {
  it('a healthy region: all good → green', () => {
    const s = signals(healthy, { today, events: [{ regionId: 'and', date: '2026-12-10', status: 'completed' }] });
    expect(s.map((x) => x.rating)).toEqual(['good', 'good', 'good', 'good']);
    expect(autoColour(healthy, s, { today }).key).toBe('G');
  });
  it('growth: from the count 4 weeks back; shrinking is bad; too new, unknown', () => {
    expect(rating(signals({ ...healthy, memberCount: 195 }, { today }), 'growth')).toBe('weak'); // 190 → 195
    expect(rating(signals({ ...healthy, memberCount: 170 }, { today }), 'growth')).toBe('bad');
    expect(rating(signals({ ...healthy, weekly: [{ week: '2026-12-14', members: 210 }] }, { today }), 'growth')).toBeNull();
  });
  it('group life: silent is bad; few posters weak', () => {
    expect(rating(signals({ ...healthy, last7: { messages: 0, posters: 0, activeDays: 0 } }, { today }), 'life')).toBe('bad');
    expect(rating(signals({ ...healthy, last7: { messages: 9, posters: 2, activeDays: 5 } }, { today }), 'life')).toBe('weak');
    expect(rating(signals({ ...healthy, last7: null }, { today }), 'life')).toBeNull();
  });
  it('head present: 7 / 14 days; a new head gets time; no head is bad; not on Telegram, unknown', () => {
    const head = (r) => rating(signals({ ...healthy, ...r }, { today }), 'head');
    expect(head({ headSeen: { headId: 'h1', day: '2026-12-06' } })).toBe('weak');
    expect(head({ headSeen: { headId: 'h1', day: '2026-11-20' } })).toBe('bad');
    expect(head({ headId: 'h2' })).toBeNull(); // just named: the bot hasn't run since
    expect(head({ headId: 'h2', headSince: { headId: 'h2', day: '2026-12-14' }, headSeen: null })).toBeNull();
    expect(head({ headId: 'h2', headSince: { headId: 'h2', day: '2026-12-01' }, headSeen: null })).toBe('bad');
    expect(head({ headId: null })).toBe('bad');
    expect(head({ headSeen: null, headTracked: false })).toBeNull();
  });
  it('work done: only events tagged with the region, held in 30 days', () => {
    const ev = [
      { regionId: 'and', date: '2026-11-10', status: 'completed' }, // too old
      { regionId: 'and', date: '2026-12-20', status: 'upcoming' }, // not yet
      { regionId: 'and', date: '2026-12-05', status: 'cancelled' },
      { regionId: 'other', date: '2026-12-05', status: 'completed' },
    ];
    expect(eventsHeld(ev, 'and', today)).toEqual([]);
    expect(rating(signals(healthy, { today, events: ev }), 'work')).toBe('weak');
  });
});

describe('the colour', () => {
  it('two bad → red; one bad → yellow; two weak → yellow', () => {
    const r = { ...healthy, memberCount: 170, last7: { messages: 0, posters: 0, activeDays: 0 } };
    expect(autoColour(r, signals(r, { today }), { today }).key).toBe('R');
    const y = { ...healthy, memberCount: 170 };
    expect(autoColour(y, signals(y, { today, events: [{ regionId: 'and', date: '2026-12-10' }] }), { today }).key).toBe('Y');
    const w = { ...healthy, memberCount: 195 }; // growth weak, no event: weak
    expect(autoColour(w, signals(w, { today }), { today }).key).toBe('Y');
  });
  it('silent 14 days → red, whatever else', () => {
    const r = { ...healthy, lastPostDay: '2026-12-01' };
    expect(silentDays(r, today)).toBe(16);
    expect(autoColour(r, signals(r, { today, events: [{ regionId: 'and', date: '2026-12-10' }] }), { today }).key).toBe('R');
    // Connected 3 days ago, nobody posted: not silent long enough.
    expect(silentDays({ group: { linkedAt: '2026-12-14T09:00:00Z' } }, today)).toBe(3);
  });
  it('not started: no group, or 0 members; too little data: no colour', () => {
    expect(autoColour({ memberCount: 50 }, [], { today }).key).toBe('N');
    expect(autoColour({ group: {}, memberCount: 0 }, [], { today }).key).toBe('N');
    const fresh = { id: 'x', group: { linkedAt: '2026-12-16T00:00:00Z' }, headId: 'h', headSince: { headId: 'h', day: '2026-12-16' } };
    expect(autoColour(fresh, signals(fresh, { today }), { today }).key).toBeNull();
  });
});

describe('the trial and who sees what', () => {
  const dept = { health: { startedAt: '2026-12-10T00:00:00Z' } };
  it('off until started; leads and managers only for 4 weeks; then everyone', () => {
    expect(healthState({}, now).started).toBe(false);
    const s = healthState(dept, now);
    expect(s.open).toBe(false);
    expect(seesHealth(s, { lead: true })).toBe(true);
    expect(seesHealth(s, { role: 'manager' })).toBe(true);
    expect(seesHealth(s, { role: 'regionHead' })).toBe(false);
    expect(healthState(dept, Date.parse('2026-12-10T00:00:00Z') + TRIAL_DAYS * 864e5).open).toBe(true);
    expect(healthState({ health: { ...dept.health, openedAt: '2026-12-12T00:00:00Z' } }, now).open).toBe(true);
  });
  it('those who don\'t see it keep December\'s colour', () => {
    const r = { ...healthy, december: { colour: 'R' } };
    expect(regionHealth(r, { dept, seen: false, now })).toEqual({ key: 'R', source: 'december' });
    expect(regionHealth(r, { dept: {}, seen: true, now }).source).toBe('december');
    expect(regionHealth(r, { dept, seen: true, now, events: [{ regionId: 'and', date: '2026-12-10' }] })).toMatchObject({ key: 'G', source: 'auto' });
  });
  it('an override wins until it ends', () => {
    const until = overrideUntil(now);
    expect(until.toISOString()).toBe('2026-12-31T19:00:00.000Z'); // 1 Jan 00:00 in Tashkent
    const r = { ...healthy, override: { colour: 'R', until: until.toISOString() } };
    expect(activeOverride(r, now).colour).toBe('R');
    expect(regionHealth(r, { dept, seen: true, now })).toMatchObject({ key: 'R', source: 'override' });
    expect(activeOverride(r, until.getTime() + 1)).toBeNull();
    expect(tashkentDay(until.getTime())).toBe('2027-01-01');
  });
  it('the head of a region never steers it; its manager and leads do', () => {
    const r = { managerId: 'm', headId: 'h' };
    expect(canSteer(r, { id: 'm' }, false)).toBe(true);
    expect(canSteer(r, { id: 'x' }, true)).toBe(true);
    expect(canSteer(r, { id: 'x' }, false)).toBe(false);
    expect(canSteer(r, { id: 'h' }, true)).toBe(false);
  });
});

/* ---------- Phase 3: weekly reports ---------- */
import {
  reportRules, mondayOf, weekDue, reportStatus, summariseReports, reportsDue, eventsOfWeek, DEFAULT_QUESTIONS,
  goalProgress, headScore, bestHeads, addMonths, monthCounts, reportsInMonth,
} from './regionHealth';

const dept = { reports: { startedAt: '2026-11-25T08:00:00Z' } }; // a Wednesday → reports from week 2026-11-23
const rr = reportRules(dept);
const ts = (iso) => ({ toMillis: () => Date.parse(iso) });

describe('weekly reports', () => {
  it('settings: off until started; defaults; bad values ignored', () => {
    expect(reportRules({}).on).toBe(false);
    expect(rr).toMatchObject({ on: true, startWeek: '2026-11-23', dueDay: 5, remindDay: 4, remindHour: 12, questions: DEFAULT_QUESTIONS });
    const own = reportRules({ reports: { startedAt: '2026-11-25T08:00:00Z', dueDay: 9, remindHour: 3, questions: [{ id: 'a', text: ' Wins ', required: true }, { id: 'b', text: '' }] } });
    expect(own).toMatchObject({ dueDay: 5, remindHour: 12, questions: [{ id: 'a', text: 'Wins', required: true }] });
  });
  it('weeks and due times (Tashkent)', () => {
    expect(mondayOf('2026-12-17')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(new Date(weekDue('2026-12-14', 5)).toISOString()).toBe('2026-12-18T18:59:59.999Z');
  });
  it('status: sent on time / late, missing after the due day, nothing before reports started', () => {
    const week = '2026-12-07';
    const due = weekDue(week, 5);
    expect(reportStatus({ status: 'sent', firstSentAt: ts('2026-12-11T10:00:00Z') }, { week, rules: rr, now })).toMatchObject({ key: 'sent', onTime: true });
    expect(reportStatus({ status: 'approved', firstSentAt: ts('2026-12-13T10:00:00Z') }, { week, rules: rr, now })).toMatchObject({ key: 'approved', onTime: false, late: true });
    expect(reportStatus(null, { week, rules: rr, now }).key).toBe('missing');
    expect(reportStatus({ status: 'draft' }, { week, rules: rr, now }).key).toBe('missing');
    expect(reportStatus(null, { week: '2026-12-14', rules: rr, now }).key).toBe('open');
    expect(reportStatus(null, { week, rules: rr, now, hasHead: false }).key).toBe('noHead');
    expect(reportStatus(null, { week: '2026-11-16', rules: rr, now }).key).toBe('before');
    // A just-sent report whose server time isn't back yet counts as on time while the week is open.
    expect(reportStatus({ status: 'sent', firstSentAt: null }, { week: '2026-12-14', rules: rr, now }).onTime).toBe(true);
    expect(due).toBeLessThan(now);
  });
  it('the region doc\'s summary: weeks since the start, due or sent', () => {
    const reps = [
      { week: '2026-11-23', status: 'approved', firstSentAt: ts('2026-11-27T10:00:00Z') },
      { week: '2026-12-07', status: 'changes', firstSentAt: ts('2026-12-12T10:00:00Z') }, // Saturday: late
      { week: '2026-12-14', status: 'sent', firstSentAt: ts('2026-12-16T10:00:00Z') },
    ];
    expect(summariseReports(reps, { rules: rr, now })).toEqual([
      { week: '2026-11-23', sent: true, onTime: true, status: 'approved' },
      { week: '2026-11-30', sent: false, onTime: false, status: 'missing' },
      { week: '2026-12-07', sent: true, onTime: false, status: 'changes' },
      { week: '2026-12-14', sent: true, onTime: true, status: 'sent' },
    ]);
    expect(summariseReports(reps, { rules: reportRules({}), now })).toEqual([]);
  });
  it('work done joins reports: good with events and 3 of 4 on time; bad with nothing at all', () => {
    const weeks = (flags) => flags.map((f, i) => ({ week: ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'][i], sent: f > 0, onTime: f === 2 }));
    const ev = [{ regionId: 'and', date: '2026-12-10', status: 'completed' }];
    const work = (reportWeeks, events) => signals({ ...healthy, reportWeeks }, { today, events, reports: rr, nowMs: now }).find((s) => s.key === 'work');
    // Only the 3 weeks past their due time count (14 Dec is due tomorrow); 3 of 4 scales to ceil(3 × 3/4) = 3 of 3.
    expect(reportsDue({ reportWeeks: weeks([2, 2, 2, 2]) }, rr, now)).toEqual({ due: 3, sent: 3, onTime: 3 });
    expect(work(weeks([2, 2, 2]), ev)).toMatchObject({ rating: 'good', value: '1 event held · 3 of 3 reports on time' });
    expect(work(weeks([2, 1, 2]), ev).rating).toBe('weak');
    expect(work(weeks([2, 2, 2]), []).rating).toBe('weak');
    expect(work(weeks([0, 0, 0]), []).rating).toBe('bad');
    // No head of region, or reports off: events only, as before.
    expect(signals({ ...healthy, headId: null, reportWeeks: weeks([0, 0, 0]) }, { today, events: [], reports: rr, nowMs: now }).find((s) => s.key === 'work').rating).toBe('weak');
  });
  it('events of a week', () => {
    const ev = [{ regionId: 'and', date: '2026-12-15', status: 'completed' }, { regionId: 'and', date: '2026-12-21' }, { regionId: 'and', date: '2026-12-16', status: 'cancelled' }];
    expect(eventsOfWeek(ev, 'and', '2026-12-14', today)).toHaveLength(1);
  });
});

/* ---------- Phase 4: goals and the month's best head of region ---------- */

describe('goals and the best head of the month', () => {
  const r = { id: 'and', name: 'Andijan', headId: 'h1', goals: { '2026-12': 220, '2026-11': 150 }, monthly: [{ month: '2026-11', start: 150, end: 180 }, { month: '2026-12', start: 180, end: 205 }] };
  it('months', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthCounts(r, '2026-12')).toEqual({ start: 180, end: 205 });
  });
  it('progress to the goal: reached, on track, behind; no goal; not counted yet', () => {
    expect(goalProgress(r, '2026-11', today)).toMatchObject({ status: 'reached', progress: 1, joined: 30 });
    // 25 of 40 by the 17th of 31 days: on track.
    expect(goalProgress(r, '2026-12', today)).toMatchObject({ status: 'onTrack', goal: 220, start: 180, end: 205 });
    expect(goalProgress({ ...r, goals: { '2026-12': 400 } }, '2026-12', today).status).toBe('behind');
    expect(goalProgress({ ...r, goals: {} }, '2026-12', today).status).toBe('noGoal');
    expect(goalProgress({ ...r, monthly: [] }, '2026-12', today).status).toBe('noData');
  });
  it('the score: goal, reports on time and events, scaled to the parts known', () => {
    const reportWeeks = [{ week: '2026-11-02', sent: true, onTime: true }, { week: '2026-11-09', sent: true, onTime: true }, { week: '2026-11-16', sent: true, onTime: false }, { week: '2026-11-23', sent: false, onTime: false }];
    const rules = reportRules({ reports: { startedAt: '2026-10-01T00:00:00Z' } });
    expect(reportsInMonth({ reportWeeks }, '2026-11', rules, now)).toEqual({ due: 4, onTime: 2 });
    const ev = [{ regionId: 'and', date: '2026-11-10', status: 'completed' }];
    const s = headScore({ ...r, reportWeeks }, { month: '2026-11', events: ev, reports: rules, now });
    // goal 40 × 1 + reports 35 × 0.5 + events 25 × 0.5 = 70
    expect(s).toMatchObject({ score: 70, joined: 30, events: 1 });
    // Reports off: goal + events only, out of 65 → (40 + 12.5) / 65.
    expect(headScore(r, { month: '2026-11', events: ev, reports: reportRules({}), now }).score).toBe(81);
    expect(headScore({ ...r, headId: null }, { month: '2026-11', now })).toBeNull();
  });
  it('ranking: best first, ties by members joined', () => {
    const a = { ...r, id: 'a', name: 'A' };
    const b = { ...r, id: 'b', name: 'B', monthly: [{ month: '2026-11', start: 100, end: 160 }], goals: { '2026-11': 120 } };
    const c = { id: 'c', name: 'C', headId: null };
    expect(bestHeads([a, b, c], { month: '2026-11', events: [], now }).map((x) => x.name)).toEqual(['B', 'A']);
  });
});
