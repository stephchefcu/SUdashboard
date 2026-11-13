// Repeating meetings: the dates of a series. Each occurrence is saved as its own
// meeting (sharing a seriesId), so rules, reminders, check-ins and minutes work
// per meeting exactly as before. Dates are YYYY-MM-DD (Tashkent days).

export const REPEATS = [
  { value: 'none', label: "Doesn't repeat" },
  { value: 'weekly', label: 'Every week' },
  { value: 'biweekly', label: 'Every 2 weeks' },
  { value: 'monthly', label: 'Every month' },
];
export const REPEAT_LABEL = { weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly' };
export const MAX_REPEATS = 26;

const daysIn = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/**
 * `count` dates starting at `start` (included). Monthly keeps the day of the
 * month, or the month's last day when it's shorter (31 Jan → 28 Feb → 31 Mar).
 */
export function repeatDates(start, repeat, count) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(start || ''));
  if (!m) return [];
  const n = Math.max(1, Math.min(MAX_REPEATS, Math.floor(Number(count) || 1)));
  if (!REPEAT_LABEL[repeat]) return [start];
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const out = [];
  for (let i = 0; i < n; i += 1) {
    let t;
    if (repeat === 'monthly') {
      const yy = y + Math.floor((mo + i) / 12);
      const mm = (mo + i) % 12;
      t = Date.UTC(yy, mm, Math.min(d, daysIn(yy, mm)));
    } else {
      t = Date.UTC(y, mo, d) + i * (repeat === 'weekly' ? 7 : 14) * 864e5;
    }
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}
