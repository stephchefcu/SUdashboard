import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { directoryEntry, directoryChange, planDirectorySync, isOrphanCheckHour, cleanMemberIds, MAX_IDS } = require('./directory.js');

describe('directoryEntry', () => {
  it('keeps only the public fields, with defaults', () => {
    expect(directoryEntry('a', { name: 'Ann', email: 'a@x', phone: '1' }))
      .toEqual({ id: 'a', name: 'Ann', role: 'Member', department: 'General' });
  });
  it('lists nobody archived or missing', () => {
    expect(directoryEntry('a', { name: 'Ann', status: 'archived' })).toBeNull();
    expect(directoryEntry('a', undefined)).toBeNull();
  });
});

describe('directoryChange', () => {
  const ann = { name: 'Ann', role: 'Head', department: 'IT' };
  const entry = { id: 'a', ...ann };
  it('writes a new or changed entry', () => {
    expect(directoryChange('a', ann, undefined)).toEqual({ set: entry });
    expect(directoryChange('a', { ...ann, role: 'Member' }, entry)).toEqual({ set: { ...entry, role: 'Member' } });
  });
  it('does nothing when the entry already matches', () => {
    expect(directoryChange('a', { ...ann, phone: 'new' }, entry)).toBeNull();
  });
  it('removes the entry of an archived or deleted member', () => {
    expect(directoryChange('a', { ...ann, status: 'archived' }, entry)).toEqual({ delete: true });
    expect(directoryChange('a', undefined, entry)).toEqual({ delete: true });
    expect(directoryChange('a', undefined, undefined)).toBeNull();
  });
});

describe('planDirectorySync', () => {
  it('reconciles adds, edits, archives and stale entries', () => {
    const members = new Map([
      ['a', { name: 'Ann' }],
      ['b', { name: 'Bob', department: 'IT' }],
      ['c', { name: 'Cy', status: 'archived' }],
      ['d', { name: 'Di' }],
    ]);
    const directory = new Map([
      ['b', { id: 'b', name: 'Bob', role: 'Member', department: 'General' }],
      ['c', { id: 'c', name: 'Cy', role: 'Member', department: 'General' }],
      ['d', { id: 'd', name: 'Di', role: 'Member', department: 'General' }],
      ['gone', { id: 'gone', name: 'X' }],
    ]);
    const plan = planDirectorySync(members, directory);
    expect(plan.sets.map((s) => s.id).sort()).toEqual(['a', 'b']);
    expect(plan.deletes.sort()).toEqual(['c', 'gone']);
  });
  it('writes nothing when everything matches', () => {
    const members = new Map([['a', { name: 'Ann' }]]);
    const directory = new Map([['a', { id: 'a', name: 'Ann', role: 'Member', department: 'General' }]]);
    expect(planDirectorySync(members, directory)).toEqual({ sets: [], deletes: [] });
  });
});

describe('isOrphanCheckHour', () => {
  it('is true only in the 04:00 Tashkent hour (UTC+5)', () => {
    expect(isOrphanCheckHour(new Date('2026-12-07T23:10:00Z'))).toBe(true);  // 04:10 Tashkent
    expect(isOrphanCheckHour(new Date('2026-12-07T22:59:00Z'))).toBe(false); // 03:59
    expect(isOrphanCheckHour(new Date('2026-12-08T00:00:00Z'))).toBe(false); // 05:00
  });
});

describe('cleanMemberIds', () => {
  it('accepts a short list of ids, deduplicated', () => {
    expect(cleanMemberIds(['a', 'a', 7])).toEqual(['a', '7']);
  });
  it('refuses empty, too long, or path-like input', () => {
    expect(cleanMemberIds([])).toBeNull();
    expect(cleanMemberIds('a')).toBeNull();
    expect(cleanMemberIds(Array.from({ length: MAX_IDS + 1 }, (_, i) => `m${i}`))).toBeNull();
    expect(cleanMemberIds(['a/b'])).toBeNull();
    expect(cleanMemberIds([{}])).toBeNull();
  });
});
