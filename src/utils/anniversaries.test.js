import { describe, it, expect } from 'vitest';
import { parseJoinDate, upcomingAnniversaries, joinedInMonth, yearsLabel } from './anniversaries';

const NOW = Date.parse('2026-11-11T06:00:00Z'); // 11:00 Tashkent, Wed 11 Nov 2026
const members = [
  { id: 'bek', name: 'Bek', joinDate: '2025-11-11' },        // 1 year today
  { id: 'ali', name: 'Ali', joinDate: '2023-11-13' },        // 3 years on Fri
  { id: 'new', name: 'New', joinDate: '2026-11-11' },        // joined today: not an anniversary
  { id: 'far', name: 'Far', joinDate: '2024-12-25' },
  { id: 'gone', name: 'Gone', joinDate: '2024-11-11', status: 'archived' },
  { id: 'none', name: 'None' },
];

describe('anniversaries', () => {
  it('parses join dates (with or without a time part)', () => {
    expect(parseJoinDate('2025-11-11')).toEqual({ year: 2025, month: 11, day: 11 });
    expect(parseJoinDate('2025-11-11T08:00:00Z')).toEqual({ year: 2025, month: 11, day: 11 });
    expect(parseJoinDate('')).toBeNull();
  });
  it('upcoming: 1+ years only, active members, soonest first', () => {
    expect(upcomingAnniversaries(members, NOW, 7).map((a) => [a.member.id, a.years, a.label]))
      .toEqual([['bek', 1, 'Today'], ['ali', 3, 'Fri 13 Nov']]);
  });
  it('29 February joiners are celebrated on 28 February in other years', () => {
    const leap = [{ id: 'l', name: 'L', joinDate: '2024-02-29' }];
    expect(upcomingAnniversaries(leap, Date.parse('2027-02-28T06:00:00Z'), 0)).toHaveLength(1);
  });
  it('joined in a month, any year, with years marked this year', () => {
    expect(joinedInMonth(members, 11, NOW).map((j) => [j.member.id, j.day, j.years]))
      .toEqual([['bek', 11, 1], ['new', 11, 0], ['ali', 13, 3]]);
  });
  it('yearsLabel', () => {
    expect(yearsLabel(1)).toBe('1 year');
    expect(yearsLabel(3)).toBe('3 years');
  });
});
