import { describe, it, expect } from 'vitest';
import { buildTree, descendantsOf, canReassign } from './orgChart';

const M = (id, reportsTo = null, name = id) => ({ id, name, reportsTo });

describe('buildTree', () => {
  it('treats members with no reportsTo as roots', () => {
    const { roots, childrenOf } = buildTree([M('a'), M('b')]);
    expect(roots.map((r) => r.id).sort()).toEqual(['a', 'b']);
    expect(childrenOf.size).toBe(0);
  });

  it('nests children under their manager', () => {
    const { roots, childrenOf } = buildTree([M('boss'), M('rep', 'boss')]);
    expect(roots.map((r) => r.id)).toEqual(['boss']);
    expect((childrenOf.get('boss') || []).map((c) => c.id)).toEqual(['rep']);
  });

  it('sorts roots and children by name', () => {
    const { roots, childrenOf } = buildTree([
      M('boss', null, 'Boss'),
      M('z', 'boss', 'Zoe'),
      M('a', 'boss', 'Ana'),
    ]);
    expect(roots.map((r) => r.id)).toEqual(['boss']);
    expect((childrenOf.get('boss') || []).map((c) => c.name)).toEqual(['Ana', 'Zoe']);
  });

  it('treats a reportsTo pointing at a missing member as a root', () => {
    const { roots } = buildTree([M('orphan', 'ghost')]);
    expect(roots.map((r) => r.id)).toEqual(['orphan']);
  });

  it('treats a self-referencing reportsTo as a root (no infinite loop)', () => {
    const { roots } = buildTree([M('self', 'self')]);
    expect(roots.map((r) => r.id)).toEqual(['self']);
  });

  it('breaks a pure cycle (A→B→A) into one root + child without dropping or duplicating anyone', () => {
    const { roots, childrenOf } = buildTree([M('a', 'b'), M('b', 'a')]);
    const placed = new Set(roots.map((r) => r.id));
    childrenOf.forEach((list) => list.forEach((c) => placed.add(c.id)));
    // Neither member vanishes, and the cycle collapses to a single root branch.
    expect(placed).toEqual(new Set(['a', 'b']));
    expect(roots.length).toBe(1);
  });

  it('ignores nullish entries and entries without an id', () => {
    const { roots } = buildTree([null, undefined, { name: 'no id' }, M('ok')]);
    expect(roots.map((r) => r.id)).toEqual(['ok']);
  });

  it('handles a deep chain without loss', () => {
    const { childrenOf } = buildTree([M('a'), M('b', 'a'), M('c', 'b'), M('d', 'c')]);
    expect(childrenOf.get('a').map((c) => c.id)).toEqual(['b']);
    expect(childrenOf.get('c').map((c) => c.id)).toEqual(['d']);
  });
});

describe('descendantsOf', () => {
  const { childrenOf } = buildTree([
    M('ceo'), M('vp', 'ceo'), M('lead', 'vp'), M('ic', 'lead'), M('other'),
  ]);

  it('returns every descendant transitively', () => {
    expect([...descendantsOf(childrenOf, 'ceo')].sort()).toEqual(['ic', 'lead', 'vp']);
  });

  it('returns an empty set for a leaf', () => {
    expect(descendantsOf(childrenOf, 'ic').size).toBe(0);
  });

  it('does not include unrelated members', () => {
    expect(descendantsOf(childrenOf, 'ceo').has('other')).toBe(false);
  });
});

describe('canReassign', () => {
  const team = [M('ceo'), M('vp', 'ceo'), M('lead', 'vp'), M('ic', 'lead')];

  it('allows moving a member under an unrelated manager', () => {
    expect(canReassign(team, 'ic', 'ceo')).toBe(true);
  });

  it('allows promoting a member to top level (null target)', () => {
    expect(canReassign(team, 'ic', null)).toBe(true);
  });

  it('rejects a no-op (already reports to that manager)', () => {
    expect(canReassign(team, 'vp', 'ceo')).toBe(false);
  });

  it('rejects making an already top-level member top-level again', () => {
    expect(canReassign(team, 'ceo', null)).toBe(false);
  });

  it('rejects dropping a member onto itself', () => {
    expect(canReassign(team, 'vp', 'vp')).toBe(false);
  });

  it('rejects a cycle: making a manager report to one of its own reports', () => {
    // ceo → ... → ic; ceo may not be moved under ic (or under vp/lead).
    expect(canReassign(team, 'ceo', 'ic')).toBe(false);
    expect(canReassign(team, 'vp', 'ic')).toBe(false);
  });

  it('rejects when the dragged member does not exist', () => {
    expect(canReassign(team, 'ghost', 'ceo')).toBe(false);
  });

  it('rejects when the target manager does not exist', () => {
    expect(canReassign(team, 'ic', 'ghost')).toBe(false);
  });
});
