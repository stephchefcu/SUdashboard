// Unit tests for functions/pushNudge.js — when a "connect Telegram" browser
// reminder goes out. Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { nudgeDecision, nudgeMessage, isDeadToken, MAX_NUDGES, FIRST_AFTER_MS, EVERY_MS } = require('./pushNudge.js');

const DAY = 864e5;
const t0 = Date.UTC(2026, 11, 1, 6);
const member = { id: 'a', name: 'Ali', status: 'active' };
const sub = { tokens: ['tok'], updatedAt: new Date(t0) };

describe('nudgeDecision', () => {
  it('waits two days after opting in, then sends', () => {
    expect(nudgeDecision({ member, sub, now: t0 + DAY }).action).toBe('wait');
    expect(nudgeDecision({ member, sub, now: t0 + FIRST_AFTER_MS }).action).toBe('send');
  });
  it('then once a week, three in all', () => {
    const state = { sent: 1, lastSentAt: new Date(t0) };
    expect(nudgeDecision({ member, sub, state, now: t0 + 6 * DAY }).action).toBe('wait');
    expect(nudgeDecision({ member, sub, state, now: t0 + EVERY_MS }).action).toBe('send');
    expect(nudgeDecision({ member, sub, state: { sent: MAX_NUDGES, lastSentAt: new Date(t0) }, now: t0 + 30 * DAY }))
      .toEqual({ action: 'drop', reason: 'sent them all' });
  });
  it('re-saving tokens later does not push the first one back when the server knows when it started', () => {
    const later = { tokens: ['tok', 'tok2'], updatedAt: new Date(t0 + 5 * DAY) };
    expect(nudgeDecision({ member, sub: later, state: { startedAt: new Date(t0) }, now: t0 + 3 * DAY }).action).toBe('send');
  });
  it('stops for good once they are on Telegram, archived or gone', () => {
    expect(nudgeDecision({ member: { ...member, telegramChatId: '9' }, sub, now: t0 + 9 * DAY }).action).toBe('drop');
    expect(nudgeDecision({ member: { ...member, status: 'archived' }, sub, now: t0 + 9 * DAY }).action).toBe('drop');
    expect(nudgeDecision({ member: null, sub, now: t0 + 9 * DAY }).action).toBe('drop');
    expect(nudgeDecision({ member, sub: { tokens: [] }, now: t0 + 9 * DAY }).action).toBe('drop');
  });
  it('accepts Firestore timestamps', () => {
    const ts = { toMillis: () => t0 };
    expect(nudgeDecision({ member, sub: { tokens: ['x'], updatedAt: ts }, now: t0 + FIRST_AFTER_MS }).action).toBe('send');
  });
});

describe('nudgeMessage', () => {
  it('is only about connecting Telegram, and links to your profile', () => {
    const m = nudgeMessage('https://site');
    expect(m.title).toMatch(/Telegram/);
    expect(m.body).toMatch(/Connect Telegram/);
    expect(m.link).toBe('https://site/app/profile');
  });
});

describe('isDeadToken', () => {
  it('knows the codes that mean a token is gone', () => {
    expect(isDeadToken('messaging/registration-token-not-registered')).toBe(true);
    expect(isDeadToken('messaging/internal-error')).toBe(false);
    expect(isDeadToken(undefined)).toBe(false);
  });
});
