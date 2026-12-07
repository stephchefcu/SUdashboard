import { describe, it, expect } from 'vitest';
import { windowStart, recentQueries, mergeSources, OPEN_STATUSES, WINDOWED, HISTORY_DAYS, ownMeetingQueries, liveQueries, historyCollections } from './liveWindow';

describe('windowStart', () => {
  it('is the Tashkent day HISTORY_DAYS ago', () => {
    // 2026-12-07 20:00 UTC is already 2026-12-08 in Tashkent (UTC+5).
    expect(windowStart(Date.parse('2026-12-07T20:00:00Z'), 10)).toBe('2026-11-28');
    expect(windowStart(Date.parse('2026-12-07T10:00:00Z'), 10)).toBe('2026-11-27');
  });
  it('reaches back past the start of last month (highlights)', () => {
    expect(HISTORY_DAYS).toBeGreaterThan(62);
  });
});

describe('recentQueries', () => {
  it('covers every windowed collection with single-field filters', () => {
    WINDOWED.forEach((col) => {
      const qs = recentQueries(col, '2026-10-01');
      expect(qs.length).toBeGreaterThan(0);
      qs.forEach(([field, op]) => {
        expect(typeof field).toBe('string');
        expect(['==', 'in', '>=']).toContain(op);
      });
    });
    expect(() => recentQueries('members', 'x')).toThrow();
  });
  it('keeps every open project and event, and recently finished ones', () => {
    expect(recentQueries('projects', '2026-10-01')).toEqual([
      ['status', 'in', OPEN_STATUSES.projects], ['completedAt', '>=', '2026-10-01'],
    ]);
    expect(OPEN_STATUSES.projects).toEqual(expect.arrayContaining(['proposed', 'todo', 'in-progress', 'review', 'done']));
    expect(OPEN_STATUSES.events).toEqual(['proposed', 'upcoming']);
  });
  it('keeps pinned announcements whatever their age', () => {
    expect(recentQueries('announcements', 'x')).toContainEqual(['pinned', '==', true]);
  });
  it('an ISO completedAt compares against the day bound as a string', () => {
    expect('2026-10-01T09:00:00.000Z' >= '2026-10-01').toBe(true);
    expect('2026-09-30T23:59:59.000Z' >= '2026-10-01').toBe(false);
  });
});

describe('mergeSources', () => {
  it('unions query results, each doc once', () => {
    const a = [{ id: '1', v: 'a' }, { id: '2' }];
    const b = [{ id: '2', v: 'b' }, { id: '3' }];
    expect(mergeSources([a, b]).map((d) => d.id)).toEqual(['1', '2', '3']);
    expect(mergeSources([a, b]).find((d) => d.id === '2').v).toBeUndefined();
    expect(mergeSources([undefined, b]).length).toBe(2);
  });
  it('uses the whole collection once it has arrived', () => {
    const full = [{ id: '9' }];
    expect(mergeSources([[{ id: '1' }]], full)).toBe(full);
  });
});

describe('private meetings', () => {
  it('a member queries only meetings they are part of, by uid and email', () => {
    const q = ownMeetingQueries('u1', 'a@x.com');
    expect(q).toContainEqual(['attendees', 'array-contains-any', ['u1', 'a@x.com']]);
    expect(q).toContainEqual(['organizer', '==', 'u1']);
    expect(q).toContainEqual(['proposedTo', 'in', ['u1', 'a@x.com']]);
    expect(q.every(([field]) => field !== 'date' && field !== 'status')).toBe(true);
    expect(ownMeetingQueries('u1', '')).toContainEqual(['createdBy', 'in', ['u1']]);
    expect(ownMeetingQueries('', 'a@x.com')).toEqual([]);
  });
  it('admins keep the date window; other collections are unchanged', () => {
    const from = '2026-01-01';
    expect(liveQueries('meetings', from, { uid: 'u1', isAdmin: true })).toEqual(recentQueries('meetings', from));
    expect(liveQueries('meetings', from, { uid: 'u1' })).toEqual(ownMeetingQueries('u1'));
    expect(liveQueries('events', from, { uid: 'u1' })).toEqual(recentQueries('events', from));
  });
  it('history never opens the whole meetings collection for a member', () => {
    expect(historyCollections(false)).not.toContain('meetings');
    expect(historyCollections(true)).toEqual(WINDOWED);
  });
});
