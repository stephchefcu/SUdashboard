import { describe, it, expect } from 'vitest';
import { kudosId, taskItemId, canThank, kudosFor, kudosRoute, receivedBy, tashkentDayKey } from './kudos';
import { parseBirthDate, birthdayOn, upcomingBirthdays, birthdayLabel, birthdaysInMonth, missingBirthdays } from './birthdays';

describe('kudos helpers', () => {
  it('ids are deterministic, so the same thanks exists once', () => {
    expect(kudosId('a', 'b', 'projects', 'p1')).toBe('a_b_projects_p1');
    expect(kudosId('a', 'b', 'tasks', taskItemId('p1', 't9'))).toBe('a_b_tasks_p1.t9');
  });
  it('general thanks use the Tashkent day', () => {
    expect(tashkentDayKey(Date.parse('2026-10-31T20:00:00Z'))).toBe('20261101'); // 01:00 next day there
  });
  it('canThank: not yourself, not archived', () => {
    expect(canThank({ id: 'a' }, { id: 'b' })).toBe(true);
    expect(canThank({ id: 'a' }, { id: 'a' })).toBe(false);
    expect(canThank({ id: 'a' }, { id: 'b', status: 'archived' })).toBe(false);
    expect(canThank(null, { id: 'b' })).toBe(false);
  });
  it('kudosFor / receivedBy', () => {
    expect(kudosFor({ itemTitle: 'Fair' })).toBe('for Fair');
    expect(kudosFor({})).toBe('');
    const all = [{ to: 'b', createdAt: 1 }, { to: 'c', createdAt: 5 }, { to: 'b', createdAt: 9 }];
    expect(receivedBy(all, 'b').map((k) => k.createdAt)).toEqual([9, 1]);
  });
});

describe('birthdays', () => {
  // 2026-11-07 10:00 Tashkent
  const NOW = Date.parse('2026-11-07T05:00:00Z');
  it('parses dates and ignores junk', () => {
    expect(parseBirthDate('2007-11-07')).toEqual({ month: 11, day: 7 });
    expect(parseBirthDate('11-07')).toEqual({ month: 11, day: 7 });
    expect(parseBirthDate('')).toBeNull();
    expect(parseBirthDate('7 Nov')).toBeNull();
    expect(parseBirthDate('2007-13-01')).toBeNull();
  });
  it('uses Tashkent days', () => {
    // 20:00 UTC on the 6th is already the 7th in Tashkent
    expect(birthdayOn({ birthDate: '2001-11-07' }, Date.parse('2026-11-06T20:00:00Z'))).toBe(true);
    expect(birthdayOn({ birthDate: '2001-11-07' }, Date.parse('2026-11-06T18:00:00Z'))).toBe(false);
  });
  it('29 February is celebrated on 28 February in other years', () => {
    expect(birthdayOn({ birthDate: '2004-02-29' }, Date.parse('2027-02-28T06:00:00Z'))).toBe(true);
    expect(birthdayOn({ birthDate: '2004-02-29' }, Date.parse('2028-02-28T06:00:00Z'))).toBe(false);
    expect(birthdayOn({ birthDate: '2004-02-29' }, Date.parse('2028-02-29T06:00:00Z'))).toBe(true);
  });
  it('upcoming: today first, archived and undated members skipped', () => {
    const members = [
      { id: 'z', name: 'Zara', birthDate: '2005-11-09' },
      { id: 'm', name: 'Mia', birthDate: '2004-11-07' },
      { id: 'g', name: 'Gone', birthDate: '2004-11-07', status: 'archived' },
      { id: 'n', name: 'No date' },
      { id: 'far', name: 'Far', birthDate: '2004-12-25' },
    ];
    const up = upcomingBirthdays(members, NOW, 7);
    expect(up.map((u) => [u.member.id, u.daysAway, u.label])).toEqual([['m', 0, 'Today'], ['z', 2, 'Mon 9 Nov']]);
  });
  it('labels show day and month only', () => {
    expect(birthdayLabel('2004-11-07')).toBe('7 November');
    expect(birthdayLabel('x')).toBe('');
  });
});

describe('birthdaysInMonth', () => {
  const members = [
    { id: 'z', name: 'Zara', birthDate: '2005-11-21' },
    { id: 'a', name: 'Ali', birthDate: '2004-11-03' },
    { id: 'b', name: 'Bek', birthDate: '2006-11-03' },
    { id: 'o', name: 'Oct', birthDate: '2004-10-31' },
    { id: 'g', name: 'Gone', birthDate: '2004-11-05', status: 'archived' },
    { id: 'n', name: 'None' },
    { id: 'x', name: 'Junk', birthDate: 'soon' },
  ];
  it('lists active members born in the month, by day then name', () => {
    expect(birthdaysInMonth(members, 11).map(({ member, day }) => [member.id, day])).toEqual([['a', 3], ['b', 3], ['z', 21]]);
    expect(birthdaysInMonth(members, '10').map(({ member }) => member.id)).toEqual(['o']);
    expect(birthdaysInMonth(members, 2)).toEqual([]);
  });
  it('counts active members with no birth date', () => {
    expect(missingBirthdays(members)).toBe(2);
  });
});

describe('kudosRoute', () => {
  it('opens what the thanks was for', () => {
    expect(kudosRoute({ kind: 'projects', itemId: 'p1' })).toBe('/app/projects/p1');
    expect(kudosRoute({ kind: 'events', itemId: 'e1' })).toBe('/app/events?open=e1');
    expect(kudosRoute({ kind: 'tasks', itemId: 'p1.t9' })).toBe('/app/projects/p1?task=t9');
    expect(kudosRoute({ kind: 'tasks', itemId: 'broken' })).toBe('');
    expect(kudosRoute({ kind: 'general', itemId: '20261209' })).toBe('');
  });
  it('an idea links only for its author (suggestions are private)', () => {
    expect(kudosRoute({ kind: 'general', itemId: 'idea-s1' })).toBe('');
    expect(kudosRoute({ kind: 'general', itemId: 'idea-s1' }, { viewerIsRecipient: true })).toBe('/app/suggestions?open=s1');
  });
});
