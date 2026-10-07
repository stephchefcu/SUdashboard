import { describe, it, expect } from 'vitest';
import { activeOrphanAlerts, ORPHAN_ALERT_WINDOW_MS } from './orphanAlerts';

const NOW = Date.parse('2026-10-07T12:00:00Z');
const ts = (msAgo) => ({ toMillis: () => NOW - msAgo });
const entry = (uid, msAgo, extra = {}) => ({ targetUid: uid, targetName: `N-${uid}`, at: ts(msAgo), ...extra });

describe('activeOrphanAlerts', () => {
  it('keeps an alert syncDirectory re-stamped recently', () => {
    expect(activeOrphanAlerts([entry('a', 60_000)], new Set(), NOW)).toEqual([
      { uid: 'a', name: 'N-a', details: null, at: NOW - 60_000 },
    ]);
  });

  it('drops an alert that stopped being re-stamped (account fixed)', () => {
    expect(activeOrphanAlerts([entry('a', ORPHAN_ALERT_WINDOW_MS + 1)], new Set(), NOW)).toEqual([]);
  });

  it('hides uids that now have a member doc or were just resolved', () => {
    expect(activeOrphanAlerts([entry('a', 1000), entry('b', 1000)], new Set(['a']), NOW).map((x) => x.uid)).toEqual(['b']);
  });

  it('collapses the per-day entries to one alert per uid (newest wins)', () => {
    const out = activeOrphanAlerts([
      entry('a', 5000, { details: 'old' }),
      entry('a', 1000, { details: 'new' }),
    ], new Set(), NOW);
    expect(out).toHaveLength(1);
    expect(out[0].details).toBe('new');
  });

  it('ignores entries without a uid or with a pending/invalid timestamp', () => {
    expect(activeOrphanAlerts([
      { targetName: 'x', at: ts(1000) },
      { targetUid: 'p', at: null },
      { targetUid: 'q', at: 'not a date' },
    ], new Set(), NOW)).toEqual([]);
  });

  it('accepts Date / ISO timestamps (local fallbacks)', () => {
    const out = activeOrphanAlerts([
      { targetUid: 'd', at: new Date(NOW - 1000) },
      { targetUid: 'i', at: new Date(NOW - 2000).toISOString() },
    ], new Set(), NOW);
    expect(out.map((x) => x.uid)).toEqual(['d', 'i']);
  });
});
