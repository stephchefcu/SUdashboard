import { describe, it, expect } from 'vitest';
import { pageKey, tashkentDate, tashkentHour, createUsageMeter, toUsageWrite, IDLE_MS, SESSION_GAP_MS } from './usage';
import { summarizeUsage, dateRange, formatDuration } from './usageStats';

// 2026-10-30 09:00 in Tashkent (UTC+5)
const T0 = Date.parse('2026-10-30T04:00:00Z');
const S = 1000;

describe('pageKey', () => {
  it('maps routes to a fixed set of keys', () => {
    expect(pageKey('/app')).toBe('dashboard');
    expect(pageKey('/app/')).toBe('dashboard');
    expect(pageKey('/app/projects')).toBe('projects');
    expect(pageKey('/app/projects/p1')).toBe('project');
    expect(pageKey('/app/team')).toBe('team');
    expect(pageKey('/app/team/u1')).toBe('profile');
    expect(pageKey('/app/profile')).toBe('profile');
    expect(pageKey('/app/events')).toBe('events');
    expect(pageKey('/app/weird/thing')).toBe('other');
    expect(pageKey('/app/__proto__')).toBe('other');
    expect(pageKey('/')).toBe('other');
  });
});

describe('Tashkent dates', () => {
  it('counts days and hours in UTC+5', () => {
    expect(tashkentDate(Date.parse('2026-10-30T19:30:00Z'))).toBe('2026-10-31'); // 00:30 next day there
    expect(tashkentHour(T0)).toBe('09');
  });
});

describe('createUsageMeter', () => {
  it('counts visible, recently-used time against the current page', () => {
    const m = createUsageMeter({ now: T0, device: 'mobile' });
    m.view('projects', T0);
    for (let t = 15; t <= 60; t += 15) m.tick(T0 + t * S, true);
    const d = m.drain()['2026-10-30'];
    expect(d.seconds).toBe(60);
    expect(d.views).toBe(1);
    expect(d.sessions).toBe(1);
    expect(d.pages.projects).toEqual({ seconds: 60, views: 1 });
    expect(d.hours['09']).toBe(60);
    expect(d.devices).toEqual({ mobile: 60 });
  });
  it('adds nothing while the tab is hidden', () => {
    const m = createUsageMeter({ now: T0 });
    m.view('dashboard', T0);
    m.tick(T0 + 30 * S, false);
    expect(m.drain()['2026-10-30'].seconds).toBe(0);
  });
  it('stops counting once nobody has touched it for a while', () => {
    const m = createUsageMeter({ now: T0 });
    m.view('dashboard', T0);
    for (let t = 30; t <= 600; t += 30) m.tick(T0 + t * S, true);
    expect(m.drain()['2026-10-30'].seconds).toBe(IDLE_MS / S);
  });
  it('caps a long gap between ticks (laptop asleep)', () => {
    const m = createUsageMeter({ now: T0 });
    m.view('dashboard', T0);
    m.interact(T0 + 3600 * S);
    m.tick(T0 + 3601 * S, true);
    expect(m.drain()['2026-10-30'].seconds).toBeLessThanOrEqual(60);
  });
  it('keeps sub-second remainders and counts a new visit after a long break', () => {
    const m = createUsageMeter({ now: T0 });
    m.view('dashboard', T0);
    for (let i = 1; i <= 4; i++) m.tick(T0 + i * 500, true); // 4 x 0.5s
    m.interact(T0 + SESSION_GAP_MS + 10 * S);
    const d = m.drain()['2026-10-30'];
    expect(d.seconds).toBe(2);
    expect(d.sessions).toBe(2);
    expect(m.hasPending()).toBe(false);
  });
});

describe('toUsageWrite', () => {
  it('turns numbers into increments and skips zeros', () => {
    const inc = (n) => ({ inc: n });
    const w = toUsageWrite('u1', '2026-10-30', { seconds: 30, views: 0, sessions: 1, pages: { team: { seconds: 30, views: 0 } }, hours: { '09': 30 }, devices: { desktop: 30 } }, inc);
    expect(w).toEqual({
      uid: 'u1', date: '2026-10-30', seconds: { inc: 30 }, sessions: { inc: 1 },
      pages: { team: { seconds: { inc: 30 } } }, hours: { '09': { inc: 30 } }, devices: { desktop: { inc: 30 } },
    });
  });
});

describe('summarizeUsage', () => {
  const members = [
    { id: 'a', name: 'Aziza', department: 'Events' },
    { id: 'b', name: 'Bek', department: 'Events' },
    { id: 'c', name: 'Cora', department: 'Marketing' },
    { id: 'gone', name: 'Gone', department: 'Events', status: 'archived' },
  ];
  const docs = [
    { uid: 'a', date: '2026-10-30', seconds: 600, views: 5, sessions: 2, pages: { projects: { seconds: 400, views: 3 }, dashboard: { seconds: 200, views: 2 } }, hours: { '09': 600 }, devices: { mobile: 600 } },
    { uid: 'a', date: '2026-10-20', seconds: 300, views: 2, sessions: 1, pages: { events: { seconds: 300, views: 2 } }, hours: { '18': 300 }, devices: { desktop: 300 } },
    { uid: 'b', date: '2026-10-29', seconds: 120, views: 1, sessions: 1, pages: { projects: { seconds: 120, views: 1 } }, hours: { '10': 120 }, devices: { desktop: 120 } },
    { uid: 'gone', date: '2026-10-30', seconds: 9999, views: 9, sessions: 1 },
    { uid: 'a', date: '2026-09-01', seconds: 9999, views: 9, sessions: 1 }, // out of range
  ];
  const s = summarizeUsage(docs, members, { today: '2026-10-30', days: 30 });

  it('excludes archived members and out-of-range days', () => {
    expect(s.totals.seconds).toBe(1020);
    expect(s.totals.members).toBe(3);
  });
  it('active today / this week / in range', () => {
    expect(s.totals.activeToday).toBe(1);
    expect(s.totals.active7).toBe(2);
    expect(s.totals.activeRange).toBe(2);
  });
  it('averages per day of use and per visit', () => {
    expect(s.totals.avgSecondsPerActiveDay).toBe(340);
    expect(s.totals.avgSessionSeconds).toBe(255);
  });
  it('daily series covers every day of the range', () => {
    expect(s.daily).toHaveLength(30);
    expect(s.daily.at(-1)).toEqual({ date: '2026-10-30', members: 1, seconds: 600 });
    expect(s.daily.at(-2).members).toBe(1);
  });
  it('pages, hours, devices, departments, top members', () => {
    expect(s.pages.map((p) => p.key)).toEqual(['projects', 'events', 'dashboard']);
    expect(s.pages[0]).toMatchObject({ label: 'Projects', seconds: 520, views: 4 });
    expect(s.hours[9].seconds).toBe(600);
    expect(s.devices).toEqual({ mobile: 600, desktop: 420 });
    expect(s.departments[0]).toEqual({ name: 'Events', members: 2, active: 2, seconds: 1020 });
    expect(s.departments[1]).toEqual({ name: 'Marketing', members: 1, active: 0, seconds: 0 });
    expect(s.topMembers[0]).toMatchObject({ uid: 'a', name: 'Aziza', seconds: 900, days: 2, lastDate: '2026-10-30' });
  });
});

describe('helpers', () => {
  it('dateRange', () => {
    expect(dateRange('2026-11-01', 3)).toEqual(['2026-10-30', '2026-10-31', '2026-11-01']);
  });
  it('formatDuration', () => {
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(40)).toBe('40s');
    expect(formatDuration(125)).toBe('2m');
    expect(formatDuration(3725)).toBe('1h 2m');
  });
});
