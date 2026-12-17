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
