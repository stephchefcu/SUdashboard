// SU anniversaries from members' joinDate (YYYY-MM-DD, set at approval):
// "🎉 Bek joined 1 year ago today" on the dashboard, and Team → Celebrations →
// Joined SU by month. Tashkent days; someone who joined on 29 February is
// celebrated on 28 February in other years. Pure helpers.

const DAY = 864e5;
const tk = (ms) => new Date(ms + 5 * 3600e3);
const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function parseJoinDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || '').trim());
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

const active = (m) => m && (m.status || '') !== 'archived';

/**
 * Active members whose SU anniversary (1 year or more) falls from today
 * through the next `days` days: [{ member, years, daysAway, label }].
 */
export function upcomingAnniversaries(members = [], now = Date.now(), days = 7) {
  const out = [];
  members.filter(active).forEach((member) => {
    const j = parseJoinDate(member.joinDate);
    if (!j) return;
    for (let i = 0; i <= days; i += 1) {
      const t = tk(now + i * DAY);
      const y = t.getUTCFullYear();
      const mo = t.getUTCMonth() + 1;
      const d = t.getUTCDate();
      const leapCase = j.month === 2 && j.day === 29 && !isLeap(y);
      const hit = leapCase ? (mo === 2 && d === 28) : (mo === j.month && d === j.day);
      if (hit && y - j.year >= 1) {
        const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
          : t.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
        out.push({ member, years: y - j.year, daysAway: i, label });
        break;
      }
    }
  });
  return out.sort((a, b) => a.daysAway - b.daysAway || b.years - a.years);
}

/**
 * Active members who joined in `month` (1–12), any year, by day:
 * [{ member, day, year, years }] — years = how many years this year marks
 * (0 = joined this year).
 */
export function joinedInMonth(members = [], month, now = Date.now()) {
  const thisYear = tk(now).getUTCFullYear();
  return members.filter(active)
    .map((member) => ({ member, j: parseJoinDate(member.joinDate) }))
    .filter(({ j }) => j && j.month === Number(month))
    .map(({ member, j }) => ({ member, day: j.day, year: j.year, years: thisYear - j.year }))
    .sort((a, b) => a.day - b.day || a.year - b.year || String(a.member.name || '').localeCompare(String(b.member.name || '')));
}

/** "1 year" / "3 years". */
export const yearsLabel = (n) => `${n} year${n === 1 ? '' : 's'}`;
