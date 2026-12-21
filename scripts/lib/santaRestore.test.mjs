import { describe, it, expect } from 'vitest';
import { readTimeBefore, lastReshuffle, restorePlan } from './santaRestore.mjs';

describe('santa restore', () => {
  it('reads a whole minute before the reshuffle', () => {
    const at = Date.UTC(2026, 11, 20, 15, 42, 37);
    expect(readTimeBefore(at)).toBe(Date.UTC(2026, 11, 20, 15, 41, 0));
  });
  it('finds the newest reshuffle', () => {
    expect(lastReshuffle([{ action: 'santa-start', atMs: 1 }, { action: 'santa-reshuffle', atMs: 5 }, { action: 'santa-reshuffle', atMs: 9 }])).toBe(9);
    expect(lastReshuffle([{ action: 'santa-start', atMs: 1 }])).toBeNull();
  });
  it('restores only a draw that fits today\'s people, and counts the changes', () => {
    const ids = ['a', 'b', 'c'];
    const old = { a: 'b', b: 'c', c: 'a' };
    expect(restorePlan(old, { a: 'c', b: 'a', c: 'b' }, ids)).toEqual({ valid: true, people: 3, missing: 0, gone: 0, changes: 3 });
    expect(restorePlan(old, old, ids).changes).toBe(0);
    expect(restorePlan(old, {}, ['a', 'b', 'c', 'd'])).toMatchObject({ valid: false, missing: 1 });
    expect(restorePlan(old, {}, ['a', 'b'])).toMatchObject({ valid: false, gone: 2 });
    expect(restorePlan({}, {}, ids).valid).toBe(false);
    expect(restorePlan({ a: 'a', b: 'c', c: 'b' }, {}, ids).valid).toBe(false);
  });
});
