// Attendance & engagement (Analytics): who comes to meetings and events, per
// member and department, and who is drifting away. Pure; dates are Tashkent days.
//
// Meeting attendance is known only for meetings that had a Telegram check-in
// (checkInSentAt / present — since 2026-11-13); earlier meetings aren't counted,
// so a rate never treats "no data" as "didn't come". Events count RSVPs
// ("I'm going") — the dashboard can't see who actually turned up.

const DAY = 864e5;
const tkDay = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
const lc = (s) => String(s || '').toLowerCase();
const NOT_HELD = ['proposed', 'denied', 'cancelled'];
const people = (m) => [...new Set([...(Array.isArray(m.attendees) ? m.attendees : []), m.organizer].filter(Boolean))];

/**
 * @returns {{
 *   trackedMeetings: number, events: number, attendanceRate: number|null, rsvps: number,
 *   members: { member, invited, attended, rate, going, last }[],
 *   departments: { name, members, invited, attended, rate, going }[],
 *   drifting: { member, last }[],
 * }}
 */
export function engagement({ members = [], meetings = [], events = [], now = Date.now(), days = 90 } = {}) {
  const today = tkDay(now);
  const since = tkDay(now - days * DAY);
  const recent = tkDay(now - 30 * DAY);
  const active = members.filter((m) => m && m.id && lc(m.status) !== 'archived' && String(m.name || '').trim());
  const stat = new Map(active.map((m) => [m.id, { member: m, invited: 0, attended: 0, going: 0, last: '' }]));
  const seen = (id, date) => { const s = stat.get(id); if (s && date > s.last) s.last = date; };

  // Every active member's latest sign of life (any time) — for "drifting".
  const lastEver = new Map();
  const mark = (id, date) => { if (date > (lastEver.get(id) || '')) lastEver.set(id, date); };

  const held = meetings.filter((m) => m && m.date && m.date <= today && !NOT_HELD.includes(lc(m.status)));
  held.forEach((m) => (Array.isArray(m.present) ? m.present : []).forEach((id) => mark(id, m.date)));
  const tracked = held.filter((m) => m.date >= since && (m.checkInSentAt || (Array.isArray(m.present) && m.present.length)));
  tracked.forEach((m) => {
    const present = new Set(Array.isArray(m.present) ? m.present : []);
    people(m).forEach((id) => {
      const s = stat.get(id);
      if (!s) return;
      s.invited += 1;
      if (present.has(id)) { s.attended += 1; seen(id, m.date); }
    });
  });

  const past = events.filter((e) => e && e.date && e.date <= today && !NOT_HELD.includes(lc(e.status)));
  past.forEach((e) => (Array.isArray(e.going) ? e.going : []).forEach((id) => mark(id, e.date)));
  const inWindow = past.filter((e) => e.date >= since);
  let rsvps = 0;
  inWindow.forEach((e) => (Array.isArray(e.going) ? e.going : []).forEach((id) => {
    const s = stat.get(id);
    if (!s) return;
    s.going += 1;
    rsvps += 1;
    seen(id, e.date);
  }));

  const rate = (a, i) => (i ? Math.round((a / i) * 100) : null);
  const list = [...stat.values()].map((s) => ({ ...s, rate: rate(s.attended, s.invited) }))
    .sort((a, b) => (b.attended + b.going) - (a.attended + a.going) || String(a.member.name).localeCompare(String(b.member.name)));

  const byDept = new Map();
  list.forEach((s) => {
    const name = s.member.department || 'No department';
    const d = byDept.get(name) || { name, members: 0, invited: 0, attended: 0, going: 0 };
    d.members += 1; d.invited += s.invited; d.attended += s.attended; d.going += s.going;
    byDept.set(name, d);
  });
  const departments = [...byDept.values()].map((d) => ({ ...d, rate: rate(d.attended, d.invited) }))
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || b.going - a.going || a.name.localeCompare(b.name));

  // Drifting: came to something before, nothing in the last 30 days.
  const drifting = active
    .filter((m) => lastEver.has(m.id) && lastEver.get(m.id) < recent)
    .map((m) => ({ member: m, last: lastEver.get(m.id) }))
    .sort((a, b) => a.last.localeCompare(b.last));

  const invited = list.reduce((n, s) => n + s.invited, 0);
  const attended = list.reduce((n, s) => n + s.attended, 0);
  return {
    trackedMeetings: tracked.length, events: inWindow.length, attendanceRate: rate(attended, invited), rsvps,
    members: list, departments, drifting,
  };
}
