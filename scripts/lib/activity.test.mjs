import { describe, it, expect } from 'vitest';
import { summarizeActivity } from './activity.mjs';

const NOW = Date.parse('2026-10-07T12:00:00Z');
const iso = (daysAgo) => new Date(NOW - daysAgo * 864e5).toISOString();
const approved = { approved: true };

describe('summarizeActivity', () => {
  const users = [
    // Signed in once in July, but the app kept them signed in: active yesterday.
    { uid: 'daily', creationTime: iso(90), lastSignInTime: iso(90), lastRefreshTime: iso(1), claims: approved },
    { uid: 'lapsed', creationTime: iso(80), lastSignInTime: iso(45), lastRefreshTime: iso(40), claims: approved },
    { uid: 'onetime', creationTime: iso(88), lastSignInTime: iso(88), lastRefreshTime: iso(88), claims: approved },
    { uid: 'admin', creationTime: iso(100), lastSignInTime: iso(3), lastRefreshTime: iso(3), claims: { admin: true } },
    { uid: 'pending', creationTime: iso(2), lastSignInTime: iso(2), claims: {} },
    { uid: 'disabled', creationTime: iso(50), lastRefreshTime: iso(1), disabled: true, claims: approved },
    { uid: 'archivedDoc', creationTime: iso(50), lastRefreshTime: iso(1), claims: approved },
  ];
  const members = new Map([
    ['daily', { name: 'Daily', department: 'Events', telegramChatId: '1' }],
    ['lapsed', { name: 'Lapsed', department: 'Welfare' }],
    ['onetime', { name: 'Once', department: 'Events' }],
    ['admin', { name: 'Boss', telegramChatId: '2' }],
    ['archivedDoc', { name: 'Gone', status: 'archived' }],
  ]);
  const { rows, totals } = summarizeActivity(users, members, NOW);

  it('counts only approved, enabled, non-archived accounts', () => {
    expect(rows.map((r) => r.uid)).toEqual(['daily', 'admin', 'lapsed', 'onetime']);
  });
  it('uses lastRefreshTime, not the console\'s last password sign-in', () => {
    expect(rows.find((r) => r.uid === 'daily').daysSinceActive).toBe(1);
  });
  it('flags people who never came back after signing up', () => {
    expect(rows.find((r) => r.uid === 'onetime').neverReturned).toBe(true);
    expect(rows.find((r) => r.uid === 'lapsed').neverReturned).toBe(false);
  });
  it('does not flag a brand-new account as "never came back" before it is a week old', () => {
    const fresh = summarizeActivity(
      [{ uid: 'new', creationTime: iso(2), lastSignInTime: iso(2), claims: { approved: true } }],
      new Map([['new', { name: 'New' }]]), NOW,
    );
    expect(fresh.rows[0].neverReturned).toBe(false);
    expect(fresh.totals.neverReturned).toBe(0);
  });
  it('totals', () => {
    expect(totals).toEqual({ members: 4, active7: 2, active30: 2, neverReturned: 1, telegramLinked: 2 });
  });
});
