// Secret Santa (temporary): dates and the countdown. Pure — unit-tested.
// Dates are Tashkent wall-clock (UTC+5, no daylight saving), like the rest of the app.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "Fri 19 Dec" from YYYY-MM-DD. */
export function dateLabel(date) {
  if (!DATE_RE.test(date || '')) return '';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/**
 * Time left until the exchange: { days, hours, minutes } while it's ahead;
 * 'today' on the day once the time has come (or on the day with no time set);
 * 'past' after that day; null with no date.
 */
export function timeLeft(date, time, now = Date.now()) {
  if (!DATE_RE.test(date || '')) return null;
  const at = Date.parse(`${date}T${TIME_RE.test(time || '') ? time : '00:00'}:00+05:00`);
  const endOfDay = Date.parse(`${date}T23:59:59+05:00`);
  if (now > endOfDay) return 'past';
  const ms = at - now;
  if (ms <= 0) return 'today';
  const mins = Math.ceil(ms / 60e3);
  return { days: Math.floor(mins / 1440), hours: Math.floor((mins % 1440) / 60), minutes: mins % 60 };
}
