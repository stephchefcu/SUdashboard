/**
 * People's SU calendars — pure. Used by calendarIo.js for:
 *  - free/busy (asking someone for a meeting, "Find a time"): only WHEN someone
 *    is busy, never what with — meetings are private (CLAUDE.md), so the
 *    server reads them and hands out time ranges only;
 *  - a member's own subscribe feed (.ics) of their SU meetings and events.
 *
 * Times are Tashkent wall-clock (UTC+5, no daylight saving), as everywhere in
 * the app. No time = an all-day note (it doesn't block slots); no end = an hour
 * (the same rule as "Add to calendar", src/utils/calendar.js).
 */
const lc = (s) => String(s || "").toLowerCase();
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})/;
const list = (v) => (Array.isArray(v) ? v : []);

// Not on: never busy, never in the feed.
const OFF = ["cancelled", "denied"];

const toMin = (time) => {
  const m = TIME_RE.exec(String(time || ""));
  if (!m) return null;
  const v = +m[1] * 60 + +m[2];
  return v >= 0 && v < 24 * 60 ? v : null;
};
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** An item's people, as identifiers (ids, uids or emails). Meetings: organiser, proposer, attendees. Events: organiser, proposer, team, going. */
function peopleOn(kind, item) {
  const it = item || {};
  const own = [it.organizer, it.proposedBy];
  const more = kind === "meetings" ? list(it.attendees) : [...list(it.assignedMembers), ...list(it.going)];
  return [...own, ...more].filter((x) => typeof x === "string" && x);
}

/** The item's time on its day: { date, start, end } in minutes, or { date, allDay }; null if undated / off. */
function timeOf(kind, item) {
  if (!item || OFF.includes(lc(item.status)) || !DATE_RE.test(String(item.date || ""))) return null;
  const start = toMin(kind === "meetings" ? item.startTime : item.time);
  if (start === null) return { date: item.date, allDay: true };
  let end = toMin(item.endTime);
  if (end === null || end <= start) end = Math.min(start + 60, 24 * 60);
  return { date: item.date, start, end };
}

/** Merge overlapping / touching ranges of one day. */
function merge(ranges) {
  const out = [];
  [...ranges].sort((a, b) => a.start - b.start).forEach((r) => {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  });
  return out;
}

/**
 * Busy time per person. `people`: [{ key, ids: [id, uid, email…] }] — key is
 * what the caller asked for. Items outside [from, to] are ignored. `extraBusy`
 * adds ranges per key (a connected Google Calendar), merged the same way.
 * @returns {{ [key]: { busy: [{ date, start, end }] (HH:MM), allDay: [date] } }}
 */
function freeBusy({ people = [], meetings = [], events = [], from, to, extraBusy = {} }) {
  const owner = new Map();
  people.forEach((p) => p.ids.filter(Boolean).forEach((id) => owner.set(lc(id), p.key)));
  const ranges = new Map(people.map((p) => [p.key, new Map()]));
  const allDay = new Map(people.map((p) => [p.key, new Set()]));
  const add = (kind, item) => {
    const t = timeOf(kind, item);
    if (!t || t.date < from || t.date > to) return;
    const keys = new Set(peopleOn(kind, item).map((x) => owner.get(lc(x))).filter(Boolean));
    keys.forEach((k) => {
      if (t.allDay) { allDay.get(k).add(t.date); return; }
      const day = ranges.get(k);
      day.set(t.date, [...(day.get(t.date) || []), { start: t.start, end: t.end }]);
    });
  };
  meetings.forEach((m) => add("meetings", m));
  events.forEach((e) => add("events", e));
  // Busy time from a connected Google Calendar: [{ date, start, end }] in minutes.
  Object.entries(extraBusy || {}).forEach(([k, rs]) => {
    const day = ranges.get(k);
    if (!day) return;
    (Array.isArray(rs) ? rs : []).forEach((r) => {
      if (!r || r.date < from || r.date > to || !(r.end > r.start)) return;
      day.set(r.date, [...(day.get(r.date) || []), { start: Math.max(0, r.start), end: Math.min(24 * 60, r.end) }]);
    });
  });
  const out = {};
  people.forEach((p) => {
    const busy = [];
    [...ranges.get(p.key).entries()].sort(([a], [b]) => a.localeCompare(b)).forEach(([date, rs]) => {
      merge(rs).forEach((r) => busy.push({ date, start: hhmm(r.start), end: r.end >= 24 * 60 ? "24:00" : hhmm(r.end) }));
    });
    out[p.key] = { busy, allDay: [...allDay.get(p.key)].sort() };
  });
  return out;
}

/* ---------- The subscribe feed (.ics) ---------- */

const pad = (n) => String(n).padStart(2, "0");
const utcStamp = (ms) => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`; };
const dayStamp = (date) => String(date).replace(/-/g, "");
const nextDay = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
const atTashkent = (date, min) => Date.parse(`${date}T00:00:00Z`) + (min - 5 * 60) * 60e3;
const icsEsc = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line) => {
  const parts = [];
  for (let i = 0; i < line.length; i += 74) parts.push((i ? " " : "") + line.slice(i, i + 74));
  return parts.join("\r\n");
};

/** Is this member (any of their ids) on the item? */
const isOn = (kind, item, ids) => { const mine = new Set(ids.filter(Boolean).map(lc)); return peopleOn(kind, item).some((x) => mine.has(lc(x))); };

/**
 * The member's SU meetings and events from `from` to `to`, as one calendar.
 * A proposal is TENTATIVE. UIDs match "Add to calendar", so a calendar app
 * recognises the same item.
 */
function feedIcs({ ids = [], meetings = [], events = [], from, to, siteUrl, nowMs = Date.now() }) {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SU Dashboard//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Student Union", "X-WR-TIMEZONE:Asia/Tashkent", "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H"];
  const entry = (kind, item) => {
    const t = timeOf(kind, item);
    if (!t || t.date < from || t.date > to || !isOn(kind, item, ids)) return;
    const route = kind === "meetings" ? `/app/meetings?open=${encodeURIComponent(item.id)}` : `/app/events?open=${encodeURIComponent(item.id)}`;
    const url = `${siteUrl}${route}`;
    const where = [item.location, item.branch, item.city].filter(Boolean).join(", ");
    const about = String((kind === "meetings" ? item.agenda || item.description : item.description) || "").trim().slice(0, 500);
    lines.push("BEGIN:VEVENT", `UID:${kind}-${item.id}@su-dashboard`, `DTSTAMP:${utcStamp(nowMs)}`);
    if (t.allDay) lines.push(`DTSTART;VALUE=DATE:${dayStamp(t.date)}`, `DTEND;VALUE=DATE:${dayStamp(nextDay(t.date))}`);
    else lines.push(`DTSTART:${utcStamp(atTashkent(t.date, t.start))}`, `DTEND:${utcStamp(atTashkent(t.date, t.end))}`);
    lines.push(`SUMMARY:${icsEsc(String(item.title || (kind === "meetings" ? "Meeting" : "Event")).slice(0, 200))}`);
    if (where) lines.push(`LOCATION:${icsEsc(where.slice(0, 200))}`);
    lines.push(`DESCRIPTION:${icsEsc([about, `Open in the SU dashboard: ${url}`].filter(Boolean).join("\n\n"))}`, `URL:${url}`);
    if (lc(item.status) === "proposed") lines.push("STATUS:TENTATIVE");
    lines.push("END:VEVENT");
  };
  meetings.forEach((m) => entry("meetings", m));
  events.forEach((e) => entry("events", e));
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/**
 * The switch for outside calendars (Settings → Workflow → Calendars,
 * settings/calendars.external): Google Calendar, the subscribe link and
 * "Add to calendar". Missing = OFF. The free-time picker doesn't depend on it.
 * Twin: externalCalendarsOn() in src/utils/permissions.js.
 */
const externalOn = (settingsDoc) => !!settingsDoc && settingsDoc.external === true;

/** A feed key: 32+ URL-safe characters (calendarIo makes 32 random bytes). */
const FEED_KEY_RE = /^[A-Za-z0-9_-]{32,64}$/;

module.exports = { peopleOn, timeOf, isOn, freeBusy, feedIcs, externalOn, FEED_KEY_RE };
