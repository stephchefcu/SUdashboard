import { describe, it, expect } from 'vitest';
import { cleanName, sameName, checkNewName, membersWith, relabel, plural, usageLabel } from './settingsLists';

describe('settings lists', () => {
  it('cleans names and compares them like people read them', () => {
    expect(cleanName('  East   Wing ')).toBe('East Wing');
    expect(sameName('tashkent ', 'Tashkent')).toBe(true);
    expect(sameName('Tashkent', 'Toshkent')).toBe(false);
    expect(sameName('', '  ')).toBe(false);
    expect(sameName(undefined, null)).toBe(false);
  });

  it('refuses blanks and near-copies, says which entry it clashes with', () => {
    expect(checkNewName(['Tashkent'], '   ')).toEqual({ ok: false, reason: 'empty' });
    expect(checkNewName(['Tashkent'], 'TASHKENT')).toEqual({ ok: false, reason: 'duplicate', existing: 'Tashkent' });
    expect(checkNewName(['Tashkent'], ' Samarkand ')).toEqual({ ok: true, name: 'Samarkand' });
    expect(checkNewName(undefined, 'X')).toEqual({ ok: true, name: 'X' });
  });

  it('a rename may change only the capitals of the entry being renamed', () => {
    expect(checkNewName(['IT', 'Events'], 'it', 'IT')).toEqual({ ok: true, name: 'it' });
    expect(checkNewName(['IT', 'Events'], 'events', 'IT')).toMatchObject({ ok: false, existing: 'Events' });
  });

  const members = [
    { id: 'a', department: 'IT', city: 'Tashkent' },
    { id: 'b', department: 'it ', city: 'tashkent' },
    { id: 'c', department: 'Events', city: 'Tashkent' },
    { id: 'd', department: 'IT', status: 'archived' },
    null,
  ];

  it('counts only active members, whatever the capitals', () => {
    expect(membersWith(members, 'department', 'IT').map((m) => m.id)).toEqual(['a', 'b']);
    expect(membersWith(members, 'city', 'Tashkent').map((m) => m.id)).toEqual(['a', 'b', 'c']);
    expect(membersWith(members, 'department', '')).toEqual([]);
  });

  it('relabels everyone with the old name, archived members too', () => {
    expect(relabel(members, 'department', 'IT', 'Tech')).toEqual([
      { id: 'a', department: 'Tech', city: 'Tashkent' },
      { id: 'b', department: 'Tech', city: 'tashkent' },
      { id: 'd', department: 'Tech', status: 'archived' },
    ]);
    expect(relabel(members, 'department', 'IT', '').every((m) => m.department === '')).toBe(true);
    expect(relabel(members, 'department', 'Nope', 'X')).toEqual([]);
  });

  it('plural', () => {
    expect(plural(1, 'member')).toBe('1 member');
    expect(plural(0, 'member')).toBe('0 members');
    expect(plural(2, 'person', 'people')).toBe('2 people');
  });

  it('usage line', () => {
    expect(usageLabel(3, 'member')).toBe('3 members');
    expect(usageLabel(1, 'event')).toBe('1 event');
    expect(usageLabel(0, 'member')).toBe('Not used');
    expect(usageLabel(0, 'member', 'No members yet')).toBe('No members yet');
  });
});
