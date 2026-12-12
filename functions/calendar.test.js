import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const cal = require('./calendar.js');

const people = [
  { key: 'b', ids: ['b', 'uid-b', 'b@x.com'] },
  { key: 'c', ids: ['c'] },
  { key: 'gone', ids: [] },
];
const meetings = [
  { id: 'm1', title: 'Secret plans', date: '2026-12-14', startTime: '10:00', endTime: '11:00', status: 'upcoming', organizer: 'boss', attendees: ['b'] },
  { id: 'm2', title: 'Overlap', date: '2026-12-14', startTime: '10:30', endTime: '12:00', status: 'upcoming', organizer: 'b@x.com', attendees: [] }, // b by email
  { id: 'm3', title: 'No end', date: '2026-12-15', startTime: '09:00', status: 'proposed', proposedBy: 'c', attendees: [] },
  { id: 'm4', title: 'Cancelled', date: '2026-12-14', startTime: '15:00', status: 'cancelled', organizer: 'b' },
  { id: 'm5', title: 'All day', date: '2026-12-16', status: 'upcoming', organizer: 'uid-b' },
  { id: 'm6', title: 'Out of range', date: '2027-01-30', startTime: '10:00', status: 'upcoming', organizer: 'b' },
];
const events = [
  { id: 'e1', title: 'Gala', date: '2026-12-14', time: '18:00', endTime: '21:00', status: 'upcoming', organizer: 'boss', going: ['c'], assignedMembers: ['b'] },
  { id: 'e2', title: 'Denied', date: '2026-12-14', time: '13:00', status: 'denied', organizer: 'c' },
];

describe('free/busy: times only, never what', () => {
  const fb = cal.freeBusy({ people, meetings, events, from: '2026-12-14', to: '2026-12-20' });
  it('merges overlaps, finds people by any id, skips cancelled / denied / out of range', () => {
    expect(fb.b.busy).toEqual([
      { date: '2026-12-14', start: '10:00', end: '12:00' },
      { date: '2026-12-14', start: '18:00', end: '21:00' },
    ]);
    expect(fb.b.allDay).toEqual(['2026-12-16']);
    expect(fb.c.busy).toEqual([
      { date: '2026-12-14', start: '18:00', end: '21:00' }, // going counts
      { date: '2026-12-15', start: '09:00', end: '10:00' }, // a proposal, no end: an hour
    ]);
    expect(fb.gone).toEqual({ busy: [], allDay: [] });
  });
  it('never carries titles, places or ids', () => {
    const json = JSON.stringify(fb);
    ['Secret', 'Gala', 'm1', 'boss'].forEach((w) => expect(json).not.toContain(w));
  });
  it('an end before the start, or past midnight, is handled', () => {
    expect(cal.timeOf('meetings', { date: '2026-12-14', startTime: '23:30', endTime: '01:00' })).toEqual({ date: '2026-12-14', start: 1410, end: 1440 });
    expect(cal.timeOf('meetings', { date: 'soon', startTime: '10:00' })).toBeNull();
  });
});

describe('the subscribe feed', () => {
  const ics = cal.feedIcs({ ids: ['b', 'uid-b', 'b@x.com'], meetings, events, from: '2026-12-01', to: '2027-01-15', siteUrl: 'https://s', nowMs: Date.UTC(2026, 11, 12) });
  it("holds the member's own items only, with Tashkent times in UTC", () => {
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('X-WR-CALNAME:Student Union');
    expect(ics).toContain('UID:meetings-m1@su-dashboard');
    expect(ics).toContain('DTSTART:20261214T050000Z'); // 10:00 Tashkent
    expect(ics).toContain('SUMMARY:Gala'); // on its team
    expect(ics).toContain('DTSTART;VALUE=DATE:20261216');
    expect(ics).not.toContain('No end'); // c's
    expect(ics).not.toContain('Cancelled');
    expect(ics).not.toContain('Out of range');
    expect(ics).toContain('URL:https://s/app/meetings?open=m1');
  });
  it('a proposal is tentative; text is escaped', () => {
    const t = cal.feedIcs({ ids: ['c'], meetings: [{ ...meetings[2], title: 'A, b; c' }], from: '2026-12-01', to: '2027-01-01', siteUrl: 'https://s' });
    expect(t).toContain('STATUS:TENTATIVE');
    expect(t).toContain('SUMMARY:A\\, b\\; c');
  });
  it('feed keys are long and URL-safe', () => {
    expect(cal.FEED_KEY_RE.test('a'.repeat(43))).toBe(true);
    expect(cal.FEED_KEY_RE.test('short')).toBe(false);
    expect(cal.FEED_KEY_RE.test(`${'a'.repeat(40)}/../x`)).toBe(false);
  });
});
