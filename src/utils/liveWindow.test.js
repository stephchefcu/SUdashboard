import { describe, it, expect } from 'vitest';
import { windowStart, recentQueries, mergeSources, OPEN_STATUSES, WINDOWED, HISTORY_DAYS } from './liveWindow';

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
