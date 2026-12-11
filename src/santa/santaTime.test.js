import { describe, it, expect } from 'vitest';
import { dateLabel, timeLeft } from './santaTime';

// 2026-12-11 10:00 in Tashkent = 05:00 UTC.
const NOW = Date.parse('2026-12-11T05:00:00Z');

describe('Secret Santa countdown', () => {
  it('counts down to the date and time, in Tashkent time', () => {
    expect(timeLeft('2026-12-18', '17:30', NOW)).toEqual({ days: 7, hours: 7, minutes: 30 });
    expect(timeLeft('2026-12-11', '10:01', NOW)).toEqual({ days: 0, hours: 0, minutes: 1 });
  });
  it('with no time, counts to the start of the day', () => {
    expect(timeLeft('2026-12-12', '', NOW)).toEqual({ days: 0, hours: 14, minutes: 0 });
  });
  it('is "today" from the time until midnight, then "past"', () => {
    expect(timeLeft('2026-12-11', '09:00', NOW)).toBe('today');
    expect(timeLeft('2026-12-11', '', NOW)).toBe('today');
    expect(timeLeft('2026-12-10', '17:00', NOW)).toBe('past');
  });
  it('needs a date', () => {
    expect(timeLeft('', '10:00', NOW)).toBeNull();
    expect(timeLeft('18/12/2026', '', NOW)).toBeNull();
  });
  it('labels the date', () => {
    expect(dateLabel('2026-12-18')).toBe('Fri 18 Dec');
    expect(dateLabel('nope')).toBe('');
  });
});
