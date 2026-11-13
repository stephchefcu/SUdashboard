import { describe, it, expect } from 'vitest';
import { engagement } from './engagement';

const NOW = Date.parse('2026-11-13T06:00:00Z');
const m = (id, department, extra = {}) => ({ id, name: `N ${id}`, department, status: 'active', ...extra });
const members = [m('a', 'Events'), m('b', 'Events'), m('c', 'Marketing'), m('old', 'Events', { status: 'archived' })];

describe('engagement', () => {
  it('counts attendance only for meetings that had a check-in', () => {
    const r = engagement({
      members, now: NOW,
      meetings: [
        { date: '2026-11-10', status: 'completed', attendees: ['a', 'b'], organizer: 'c', checkInSentAt: 'x', present: ['a', 'c'] },
        { date: '2026-11-03', status: 'completed', attendees: ['a', 'b'], organizer: 'c' }, // before check-ins: ignored
        { date: '2026-11-20', status: 'upcoming', attendees: ['a'], checkInSentAt: 'x' }, // future
        { date: '2026-11-09', status: 'cancelled', attendees: ['a'], checkInSentAt: 'x' },
      ],
    });
    expect(r.trackedMeetings).toBe(1);
    expect(r.attendanceRate).toBe(67); // 2 of 3
    const by = Object.fromEntries(r.members.map((s) => [s.member.id, s]));
    expect([by.a.invited, by.a.attended, by.a.rate]).toEqual([1, 1, 100]);
    expect([by.b.invited, by.b.attended, by.b.rate]).toEqual([1, 0, 0]);
    expect(by.old).toBeUndefined();
  });

  it('counts RSVPs to past events, and groups by department', () => {
    const r = engagement({
      members, now: NOW,
      events: [
        { date: '2026-11-01', status: 'archived', going: ['a', 'b', 'old'] },
        { date: '2026-12-01', status: 'upcoming', going: ['a'] }, // future
        { date: '2026-11-02', status: 'denied', going: ['c'] },
      ],
    });
    expect([r.events, r.rsvps]).toEqual([1, 2]);
    expect(r.departments.find((d) => d.name === 'Events')).toMatchObject({ members: 2, going: 2, rate: null });
  });

  it('drifting: active before, nothing in the last 30 days', () => {
    const r = engagement({
      members, now: NOW,
      events: [{ date: '2026-09-01', status: 'archived', going: ['a', 'b'] }, { date: '2026-11-05', status: 'archived', going: ['b'] }],
    });
    expect(r.drifting.map((d) => [d.member.id, d.last])).toEqual([['a', '2026-09-01']]);
  });
});
