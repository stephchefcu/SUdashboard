import { describe, it, expect } from 'vitest';
import { findPossibleDuplicates, isNameOnly, decisionsByApplication, managerOptionGroups } from './applicationReview';

describe('findPossibleDuplicates', () => {
  const app = { id: 'a1', name: 'John Doe', email: ' John@Example.com ', phone: '+998 90 123-45-67', status: 'pending' };

  it('matches members on email case-insensitively, including archived ones', () => {
    const out = findPossibleDuplicates(app, [{ id: 'm1', name: 'Someone', email: 'john@example.com', status: 'archived' }]);
    expect(out).toEqual([{ kind: 'member', id: 'm1', name: 'Someone', status: 'archived', on: ['email'] }]);
  });

  it('matches phones written differently by their last 9 digits', () => {
    const out = findPossibleDuplicates(app, [{ id: 'm1', name: 'X', phone: '90 1234567' }]);
    expect(out[0].on).toEqual(['phone']);
  });

  it('never matches on a too-short or empty phone', () => {
    expect(findPossibleDuplicates({ id: 'a', phone: '123' }, [{ id: 'm', phone: '123' }])).toEqual([]);
    expect(findPossibleDuplicates({ id: 'a', phone: '' }, [{ id: 'm', phone: '' }])).toEqual([]);
  });

  it('matches names regardless of word order, case and spacing', () => {
    const out = findPossibleDuplicates(app, [{ id: 'm1', name: 'doe   JOHN' }]);
    expect(out[0].on).toEqual(['name']);
    expect(isNameOnly(out)).toBe(true);
  });

  it('skips the application itself and the member created from it', () => {
    expect(findPossibleDuplicates(app, [{ id: 'a1', email: 'john@example.com' }], [app])).toEqual([]);
  });

  it('includes other pending/rejected applications but not approved ones', () => {
    const out = findPossibleDuplicates(app, [], [
      { id: 'a2', name: 'J', email: 'john@example.com', status: 'rejected' },
      { id: 'a3', name: 'J', email: 'john@example.com', status: 'approved' },
    ]);
    expect(out.map((d) => [d.kind, d.id, d.status])).toEqual([['application', 'a2', 'rejected']]);
  });

  it('orders strongest matches first', () => {
    const out = findPossibleDuplicates(app, [
      { id: 'name', name: 'John Doe' },
      { id: 'both', name: 'John Doe', email: 'john@example.com' },
      { id: 'mail', email: 'john@example.com' },
    ]);
    expect(out.map((d) => d.id)).toEqual(['both', 'mail', 'name']);
    expect(isNameOnly(out)).toBe(false);
  });

  it('handles missing input', () => {
    expect(findPossibleDuplicates(null, [{ id: 'm' }])).toEqual([]);
    expect(findPossibleDuplicates({ id: 'a' }, [null, { id: 'm' }])).toEqual([]);
  });
});

describe('decisionsByApplication', () => {
  const at = (ms) => ({ toMillis: () => ms });

  it('keeps the latest approve/reject per application and ignores other actions', () => {
    const map = decisionsByApplication([
      { action: 'application_rejected', targetUid: 'a1', actorEmail: 'x@su', at: at(1) },
      { action: 'member_approved', targetUid: 'a1', actorEmail: 'y@su', at: at(5) },
      { action: 'member_archived', targetUid: 'a1', actorEmail: 'z@su', at: at(9) },
      { action: 'member_approved', targetUid: 'a2', at: null },
    ]);
    expect([...map.keys()]).toEqual(['a1']);
    expect(map.get('a1')).toEqual({ action: 'member_approved', actorEmail: 'y@su', actorUid: null, at: 5 });
  });
});

describe('managerOptionGroups', () => {
  it('drops archived members, groups by department, sorts groups and names', () => {
    const groups = managerOptionGroups([
      { id: '1', name: 'Zed', department: 'Media' },
      { id: '2', name: 'Amy', department: 'Media' },
      { id: '3', name: 'Bob', department: 'Events' },
      { id: '4', name: 'Old', department: 'Events', status: 'archived' },
      { id: '5', name: 'Nod' },
      null,
    ]);
    expect(groups.map((g) => [g.label, g.members.map((m) => m.name)])).toEqual([
      ['Events', ['Bob']],
      ['Media', ['Amy', 'Zed']],
      ['No department', ['Nod']],
    ]);
  });
});
