import { describe, it, expect } from 'vitest';
import { isSameValue, computeSavePatch, isEmptyPatch, applyPatch, withoutUndefined } from './savePatch';

describe('isSameValue', () => {
  it('compares primitives, arrays and nested maps by value', () => {
    expect(isSameValue('a', 'a')).toBe(true);
    expect(isSameValue(['x', 'y'], ['x', 'y'])).toBe(true);
    expect(isSameValue(['x', 'y'], ['y', 'x'])).toBe(false);
    expect(isSameValue({ linkedin: 'a', instagram: '' }, { instagram: '', linkedin: 'a' })).toBe(true);
    expect(isSameValue({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(isSameValue(null, undefined)).toBe(false);
    expect(isSameValue(0, '0')).toBe(false);
  });
  it('treats an undefined map entry as absent', () => {
    expect(isSameValue({ a: 1, b: undefined }, { a: 1 })).toBe(true);
  });
  it('uses isEqual for Firestore Timestamps', () => {
    const ts = (ms) => ({ ms, isEqual: (o) => !!o && o.ms === ms });
    expect(isSameValue(ts(5), ts(5))).toBe(true);
    expect(isSameValue(ts(5), ts(6))).toBe(false);
    expect(isSameValue(ts(5), '5')).toBe(false);
  });
});

describe('computeSavePatch', () => {
  const opened = { id: 'p1', title: 'Old', status: 'proposed', tags: ['a'] };

  it('a create (no base) writes every defined field', () => {
    expect(computeSavePatch(null, { id: 'n', title: 'T', gone: undefined }))
      .toEqual({ set: { id: 'n', title: 'T' }, remove: [] });
  });

  // The motivating bug: the editor opened the item while it was 'proposed'; a
  // manager approved it meanwhile. Saving a title change must not write the
  // stale status back.
  it('writes only fields the editor changed — not stale copies of the rest', () => {
    const saved = { ...opened, title: 'New' };
    expect(computeSavePatch(opened, saved)).toEqual({ set: { title: 'New' }, remove: [] });
  });

  it('an explicit undefined deletes the field', () => {
    const p = computeSavePatch({ id: 'p', status: 'done', completedAt: 'x' }, { id: 'p', status: 'todo', completedAt: undefined });
    expect(p).toEqual({ set: { status: 'todo' }, remove: ['completedAt'] });
  });

  it('omission deletes only with deleteOmitted (an explicit edit base)', () => {
    const base = { id: 'm', title: 'T', reminder24hSentAt: 'then' };
    const item = { id: 'm', title: 'T' };
    expect(computeSavePatch(base, item).remove).toEqual([]);
    expect(computeSavePatch(base, item, { deleteOmitted: true }).remove).toEqual(['reminder24hSentAt']);
  });

  it('never deletes a field the base never had (e.g. one written by someone else)', () => {
    const p = computeSavePatch({ id: 'u' }, { id: 'u', telegramChatId: undefined }, { deleteOmitted: true });
    expect(p.remove).toEqual([]);
  });

  it('replaces a changed array or map as a whole', () => {
    const p = computeSavePatch(opened, { ...opened, tags: ['a', 'b'] });
    expect(p.set).toEqual({ tags: ['a', 'b'] });
  });

  it('an unchanged save is empty', () => {
    expect(isEmptyPatch(computeSavePatch(opened, { ...opened }))).toBe(true);
    expect(isEmptyPatch(computeSavePatch(opened, { ...opened, title: 'x' }))).toBe(false);
  });
});

describe('applyPatch', () => {
  it('keeps live fields the save did not touch and applies set/remove', () => {
    const live = { id: 'u', name: 'A', telegramChatId: '42', completedAt: 'x' };
    expect(applyPatch(live, { set: { name: 'B' }, remove: ['completedAt'] }))
      .toEqual({ id: 'u', name: 'B', telegramChatId: '42' });
  });
});

describe('withoutUndefined', () => {
  it('drops undefined-valued keys only', () => {
    expect(withoutUndefined({ a: 1, b: undefined, c: null, d: '' })).toEqual({ a: 1, c: null, d: '' });
  });
});
