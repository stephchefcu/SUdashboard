import { describe, it, expect } from 'vitest';
import { repeatDates } from './recurrence';

describe('repeatDates', () => {
  it('weekly and every two weeks', () => {
    expect(repeatDates('2026-11-16', 'weekly', 3)).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
    expect(repeatDates('2026-12-21', 'biweekly', 3)).toEqual(['2026-12-21', '2027-01-04', '2027-01-18']);
  });
  it('monthly keeps the day, or the last day of a shorter month', () => {
    expect(repeatDates('2027-01-31', 'monthly', 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(repeatDates('2026-11-15', 'monthly', 3)).toEqual(['2026-11-15', '2026-12-15', '2027-01-15']);
  });
  it('no repeat, bad input and the cap', () => {
    expect(repeatDates('2026-11-16', 'none', 5)).toEqual(['2026-11-16']);
    expect(repeatDates('nope', 'weekly', 3)).toEqual([]);
    expect(repeatDates('2026-11-16', 'weekly', 99)).toHaveLength(26);
  });
});
