import { describe, it, expect } from 'vitest';
import { toMin, hhmm, addDays, tashkentNow, busyOn, allDayOn, startTimes, dayLoad, dayChip, DAY_START, DAY_END } from './availability';

const result = {
  people: {
    a: { busy: [{ date: '2026-12-14', start: '10:00', end: '11:00' }, { date: '2026-12-15', start: '09:00', end: '10:00' }], allDay: ['2026-12-16'] },
    b: { busy: [{ date: '2026-12-14', start: '10:30', end: '12:00' }, { date: '2026-12-14', start: '23:00', end: '24:00' }], allDay: [] },
  },
};
const PAST = { date: '2026-01-01', min: 0 };

describe('availability', () => {
  it('converts times and dates', () => {
    expect(toMin('09:30')).toBe(570);
    expect(toMin('')).toBe(null);
    expect(hhmm(570)).toBe('09:30');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    // 20:00 UTC is 01:00 the next day in Tashkent
    expect(tashkentNow(Date.parse('2026-12-14T20:00:00Z'))).toEqual({ date: '2026-12-15', min: 60 });
  });

  it('merges everyone’s busy time on a day', () => {
    expect(busyOn(result, '2026-12-14')).toEqual([{ start: 600, end: 720 }, { start: 1380, end: 1440 }]);
    expect(busyOn(result, '2026-12-14', ['a'])).toEqual([{ start: 600, end: 660 }]);
    expect(busyOn(result, '2026-12-20')).toEqual([]);
    expect(busyOn(null, '2026-12-14')).toEqual([]);
  });

  it('names who has an all-day item', () => {
    expect(allDayOn(result, '2026-12-16')).toEqual(['a']);
    expect(allDayOn(result, '2026-12-14')).toEqual([]);
  });

  it('offers 08:00–22:00 start times, free only when the whole length fits', () => {
    const busy = busyOn(result, '2026-12-14');
    const times = startTimes({ busy, date: '2026-12-14', duration: 60, now: PAST });
    expect(times[0].start).toBe('08:00');
    expect(times[times.length - 1]).toEqual({ start: '21:00', end: '22:00', free: true });
    const at = (t) => times.find((x) => x.start === t);
    expect(at('09:00').free).toBe(true); // 09:00–10:00 touches 10:00 only at the edge
    expect(at('09:30').free).toBe(false); // runs into 10:00
    expect(at('11:30').free).toBe(false);
    expect(at('12:00').free).toBe(true);
    expect(startTimes({ busy: [], date: '2026-12-14', duration: 120, now: PAST }).at(-1).start).toBe('20:00');
  });

  it('skips today’s past times and past days', () => {
    const now = { date: '2026-12-14', min: 13 * 60 + 10 };
    expect(startTimes({ date: '2026-12-14', now })[0].start).toBe('13:30');
    expect(startTimes({ date: '2026-12-13', now })).toEqual([]);
  });

  it('measures how full a day is within 08:00–22:00', () => {
    expect(dayLoad([])).toBe(0);
    expect(dayLoad([{ start: DAY_START, end: DAY_END }])).toBe(1);
    expect(dayLoad([{ start: 0, end: DAY_START }])).toBe(0);
    expect(dayLoad([{ start: 600, end: 1020 }])).toBe(0.5);
  });

  it('labels days', () => {
    expect(dayChip('2026-12-14', '2026-12-14')).toBe('Today');
    expect(dayChip('2026-12-15', '2026-12-14')).toBe('Tomorrow');
    expect(dayChip('2026-12-17', '2026-12-14')).toBe('Thu 17');
  });
});
