import { describe, it, expect } from 'vitest';
import g from './googleCal.js';
import cal from './calendar.js';

describe('googleCal', () => {
  it('asks Google for both scopes, offline, with the state', () => {
    const u = new URL(g.authUrl({ redirectUri: 'https://x.web.app/calendar/google', state: 'abc' }));
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(u.searchParams.get('scope').split(' ')).toEqual(g.SCOPES);
    expect(u.searchParams.get('access_type')).toBe('offline');
    expect(u.searchParams.get('prompt')).toBe('consent');
    expect(u.searchParams.get('state')).toBe('abc');
    expect(u.searchParams.get('client_id')).toMatch(/\.apps\.googleusercontent\.com$/);
  });

  it('reads which boxes the member ticked', () => {
    expect(g.granted(g.SCOPES.join(' '))).toEqual({ freeBusy: true, canWrite: true });
    expect(g.granted(g.SCOPE_CALENDAR)).toEqual({ freeBusy: false, canWrite: true });
    expect(g.granted('')).toEqual({ freeBusy: false, canWrite: false });
  });

  it('keeps the refresh token encrypted; a wrong secret or a changed byte reads nothing', () => {
    const blob = g.seal('1//refresh-token', 's3cret');
    expect(blob).not.toContain('refresh');
    expect(g.unseal(blob, 's3cret')).toBe('1//refresh-token');
    expect(g.unseal(blob, 'other')).toBe(null);
    const parts = blob.split('.');
    parts[3] = parts[3].slice(0, -2) + (parts[3].endsWith('AA') ? 'BB' : 'AA');
    expect(g.unseal(parts.join('.'), 's3cret')).toBe(null);
    expect(g.unseal('junk', 's3cret')).toBe(null);
    expect(g.seal('a', 's').split('.')[1]).not.toBe(g.seal('a', 's').split('.')[1]); // a fresh IV each time
  });

  it('turns Google busy times into Tashkent day ranges, split at midnight', () => {
    // 09:00–10:30 UTC = 14:00–15:30 Tashkent
    expect(g.busyFromGoogle([{ start: '2026-12-14T09:00:00Z', end: '2026-12-14T10:30:00Z' }], '2026-12-14', '2026-12-20'))
      .toEqual([{ date: '2026-12-14', start: 840, end: 930 }]);
    // 22:00 Tashkent to 01:00 the next day
    expect(g.busyFromGoogle([{ start: '2026-12-14T22:00:00+05:00', end: '2026-12-15T01:00:00+05:00' }], '2026-12-14', '2026-12-20'))
      .toEqual([{ date: '2026-12-14', start: 1320, end: 1440 }, { date: '2026-12-15', start: 0, end: 60 }]);
    // Outside the window, broken or empty: nothing
    expect(g.busyFromGoogle([{ start: '2026-12-30T09:00:00Z', end: '2026-12-30T10:00:00Z' }], '2026-12-14', '2026-12-20')).toEqual([]);
    expect(g.busyFromGoogle([{ start: 'x', end: 'y' }, null], '2026-12-14', '2026-12-20')).toEqual([]);
    expect(g.timeWindow('2026-12-14', '2026-12-20')).toEqual({ timeMin: '2026-12-14T00:00:00+05:00', timeMax: '2026-12-21T00:00:00+05:00' });
  });

  it('adds Google busy time to the SU busy time, merged', () => {
    const r = cal.freeBusy({
      people: [{ key: 'b', ids: ['b'] }],
      meetings: [{ id: 'm1', date: '2026-12-14', startTime: '15:00', attendees: ['b'] }],
      from: '2026-12-14', to: '2026-12-20',
      extraBusy: { b: [{ date: '2026-12-14', start: 840, end: 930 }, { date: '2026-12-30', start: 0, end: 60 }], nobody: [{ date: '2026-12-14', start: 0, end: 60 }] },
    });
    expect(r.b.busy).toEqual([{ date: '2026-12-14', start: '14:00', end: '16:00' }]);
    expect(r.nobody).toBeUndefined();
  });

  it('builds Google events from SU items, with stable ids', () => {
    const id = g.eventId('meetings', 'm1');
    expect(id).toMatch(/^[a-v0-9]{5,1024}$/);
    expect(g.eventId('meetings', 'm1')).toBe(id);
    expect(g.eventId('events', 'm1')).not.toBe(id);
    const timed = g.eventBody('meetings', { id: 'm1', title: 'Weekly sync', date: '2026-12-14', startTime: '15:00', location: 'Room 204', status: 'upcoming' }, 'https://x');
    expect(timed).toMatchObject({ summary: 'Weekly sync', location: 'Room 204', status: 'confirmed',
      start: { dateTime: '2026-12-14T15:00:00', timeZone: 'Asia/Tashkent' }, end: { dateTime: '2026-12-14T16:00:00', timeZone: 'Asia/Tashkent' } });
    expect(timed.description).toContain('https://x/app/meetings?open=m1');
    expect(g.eventBody('events', { id: 'e1', title: 'Gala', date: '2026-12-14', status: 'proposed' }, 'https://x'))
      .toMatchObject({ status: 'tentative', start: { date: '2026-12-14' }, end: { date: '2026-12-15' } });
    expect(g.eventBody('events', { id: 'e2', date: '2026-12-14', status: 'cancelled' }, 'https://x')).toBe(null);
    expect(g.eventBody('meetings', { id: 'm3', date: '2026-12-14', startTime: '23:30', endTime: '23:59' }, 'https://x').end.dateTime).toBe('2026-12-14T23:59:00');
  });

  it('syncs only the member’s own items, and only what changed', () => {
    const meetings = [
      { id: 'm1', title: 'Mine', date: '2026-12-14', startTime: '15:00', attendees: ['b'] },
      { id: 'm2', title: 'Not mine', date: '2026-12-14', startTime: '16:00', attendees: ['c'] },
      { id: 'm3', title: 'Too late', date: '2027-09-01', startTime: '16:00', attendees: ['b'] },
    ];
    const events = [{ id: 'e1', title: 'Going', date: '2026-12-15', time: '18:00', going: ['b@x.com'] }];
    const want = g.desiredEvents({ ids: ['b', 'b@x.com'], meetings, events, from: '2026-12-10', to: '2027-01-31', siteUrl: 'https://x' });
    expect([...want.keys()].sort()).toEqual([g.eventId('meetings', 'm1'), g.eventId('events', 'e1')].sort());
    const first = g.syncPlan(want, {});
    expect(first.put).toHaveLength(2);
    expect(first.del).toEqual([]);
    const synced = Object.fromEntries(first.put.map((p) => [p.id, p.hash]));
    expect(g.syncPlan(want, synced)).toEqual({ put: [], del: [] });
    // Rescheduled one, removed the other
    const later = g.desiredEvents({ ids: ['b'], meetings: [{ ...meetings[0], startTime: '17:00' }], events: [], from: '2026-12-10', to: '2027-01-31', siteUrl: 'https://x' });
    const plan = g.syncPlan(later, synced);
    expect(plan.put.map((p) => p.id)).toEqual([g.eventId('meetings', 'm1')]);
    expect(plan.del).toEqual([g.eventId('events', 'e1')]);
  });
});

describe('instant updates: whose calendars, and who may ask', () => {
  it('takes the item’s people now and before, once each, capped', () => {
    const m = { organizer: 'a', proposedBy: 'a', attendees: ['b', 'B', 'c@x.com'] };
    expect(g.pushPeople('meetings', m, ['d', 'a', 'x/y', 5])).toEqual(['a', 'b', 'c@x.com', 'd']);
    expect(g.pushPeople('events', null, ['e'])).toEqual(['e']);
    expect(g.pushPeople('events', { going: Array.from({ length: 80 }, (_, i) => `p${i}`) }, []).length).toBe(60);
  });
  it('only someone on it, or an admin', () => {
    expect(g.mayPush(['me', 'me@x.com'], ['ME@x.com', 'b'], false)).toBe(true);
    expect(g.mayPush(['me'], ['b'], false)).toBe(false);
    expect(g.mayPush(['me'], ['b'], true)).toBe(true);
  });
});
