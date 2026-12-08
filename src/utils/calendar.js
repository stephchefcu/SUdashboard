/**
 * "Add to calendar" for an event or a meeting: a Google Calendar link and an
 * .ics file (Apple Calendar, Outlook, the phone's own calendar).
 *
 * Times in the app are Tashkent wall-clock times (UTC+5, no daylight saving),
 * so they're turned into UTC here and written with a trailing Z — every
 * calendar then shows them in the reader's own zone. An item with no time is an
 * all-day entry; one with no end time lasts an hour.
 */

const TASHKENT_OFFSET_H = 5;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{1,2}):(\d{2})/;

const pad = (n) => String(n).padStart(2, '0');
const utcStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const dayStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;

/** "2026-12-10" + "18:00" (Tashkent) → a Date, or null. */
function tashkentTime(date, time) {
  const d = DATE_RE.exec(String(date || ''));
  const t = TIME_RE.exec(String(time || ''));
  if (!d || !t) return null;
  return new Date(Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1] - TASHKENT_OFFSET_H, +t[2]));
}

/**
 * The calendar entry for an item, or null when it can't go in a calendar
 * (no date, or cancelled / denied).
 * @param {'events'|'meetings'} kind
 * @param {Object} item
 * @param {string} url  link back to it in the dashboard
 */
export function calendarEntry(kind, item, url = '') {
  if (!item) return null;
  const status = String(item.status || '').toLowerCase();
  if (['cancelled', 'denied'].includes(status)) return null;
  const d = DATE_RE.exec(String(item.date || ''));
  if (!d) return null;
  const startTime = kind === 'meetings' ? item.startTime : item.time;
  const start = tashkentTime(item.date, startTime);
  let end = start && tashkentTime(item.date, item.endTime);
  if (start && (!end || end <= start)) end = new Date(start.getTime() + 3600e3);
  const day = new Date(Date.UTC(+d[1], +d[2] - 1, +d[3]));
  const where = [item.location, item.branch, item.city].filter(Boolean).join(', ');
  const about = String(item.description || '').trim().slice(0, 500);
  return {
    uid: `${kind}-${item.id}@su-dashboard`,
    title: String(item.title || (kind === 'meetings' ? 'Meeting' : 'Event')).slice(0, 200),
    allDay: !start,
    start: start || day,
    end: end || new Date(day.getTime() + 864e5),
    location: where,
    details: [about, url && `Open in the SU dashboard: ${url}`].filter(Boolean).join('\n\n'),
    url,
  };
}

/** A Google Calendar "add event" link for an entry. */
export function googleCalendarUrl(e) {
  const dates = e.allDay ? `${dayStamp(e.start)}/${dayStamp(e.end)}` : `${utcStamp(e.start)}/${utcStamp(e.end)}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates });
  if (e.details) q.set('details', e.details);
  if (e.location) q.set('location', e.location);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

// iCalendar text: escape \ ; , and newlines; fold lines over 75 characters.
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (line) => {
  const parts = [];
  for (let i = 0; i < line.length; i += 74) parts.push((i ? ' ' : '') + line.slice(i, i + 74));
  return parts.join('\r\n');
};

/** The .ics file text for an entry. */
export function icsText(e, now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SU Dashboard//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${utcStamp(now)}`,
    e.allDay ? `DTSTART;VALUE=DATE:${dayStamp(e.start)}` : `DTSTART:${utcStamp(e.start)}`,
    e.allDay ? `DTEND;VALUE=DATE:${dayStamp(e.end)}` : `DTEND:${utcStamp(e.end)}`,
    `SUMMARY:${esc(e.title)}`,
    e.location && `LOCATION:${esc(e.location)}`,
    e.details && `DESCRIPTION:${esc(e.details)}`,
    e.url && `URL:${e.url}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

/** A safe file name for the .ics download. */
export const icsFileName = (e) => `${String(e.title).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'event'}.ics`;
