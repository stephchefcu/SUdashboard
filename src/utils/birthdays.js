// Birthdays from members' birthDate (YYYY-MM-DD). Only day and month are ever
// shown — never the year or age. Days are Tashkent days. Someone born on
// 29 February is celebrated on 28 February in non-leap years. Pure helpers;
// functions/birthdays.js mirrors birthdayOn() for the Telegram greetings.

const DAY = 864e5;
const tk = (ms) => new Date(ms + 5 * 3600e3); // a Date whose UTC fields are Tashkent's

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** { month, day } from 'YYYY-MM-DD' (or 'MM-DD'), or null if it isn't a date. */
export function parseBirthDate(value) {
  const m = /^(?:\d{4}-)?(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

/** Is a birthday (month/day) celebrated on this calendar date? */
export function celebratedOn({ month, day }, y, m, d) {
  if (month === 2 && day === 29 && !isLeap(y)) return m === 2 && d === 28;
  return month === m && day === d;
}

/** Is it `member`'s birthday on the Tashkent day containing `ms`? */
export function birthdayOn(member, ms) {
  const b = parseBirthDate(member?.birthDate);
  if (!b) return false;
  const t = tk(ms);
  return celebratedOn(b, t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * Active members with a birthday from today through the next `days` days,
 * soonest first: [{ member, daysAway, label }] where label is "Today",
 * "Tomorrow" or "Fri 7 Nov".
 */
export function upcomingBirthdays(members = [], now = Date.now(), days = 7) {
  const out = [];
  members.forEach((member) => {
    if (!member || (member.status || '') === 'archived') return;
    for (let i = 0; i <= days; i += 1) {
      const ms = now + i * DAY;
      if (birthdayOn(member, ms)) {
        const t = tk(ms);
        const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
          : t.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
        out.push({ member, daysAway: i, label });
        break;
      }
    }
  });
  return out.sort((a, b) => a.daysAway - b.daysAway || String(a.member.name || '').localeCompare(String(b.member.name || '')));
}

/** "7 November" — day and month only, for a profile. */
export function birthdayLabel(value) {
  const b = parseBirthDate(value);
  if (!b) return '';
  return new Date(Date.UTC(2000, b.month - 1, b.day)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/**
 * Active members born in `month` (1–12), by day then name: [{ member, day }].
 * Someone born on 29 February is listed under February (their real date).
 */
export function birthdaysInMonth(members = [], month) {
  return members
    .filter((m) => m && (m.status || '') !== 'archived')
    .map((member) => ({ member, b: parseBirthDate(member.birthDate) }))
    .filter(({ b }) => b && b.month === Number(month))
    .map(({ member, b }) => ({ member, day: b.day }))
    .sort((a, b) => a.day - b.day || String(a.member.name || '').localeCompare(String(b.member.name || '')));
}

/** How many active members have no (valid) birth date saved. */
export const missingBirthdays = (members = []) =>
  members.filter((m) => m && (m.status || '') !== 'archived' && !parseBirthDate(m.birthDate)).length;
