// Picking a meeting time from people's free/busy (functions/calendarIo.js
// freeBusy). Pure. Times are Tashkent wall-clock "HH:MM"; a day offers
// 08:00–22:00 — the hours the bot may message people — in 30-minute steps.

export const DAY_START = 8 * 60;
export const DAY_END = 22 * 60;
export const STEP = 30;
export const DURATIONS = [15, 30, 45, 60, 90, 120];

const DAY = 864e5;
export const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null; };
export const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const tashkentNow = (ms = Date.now()) => { const d = new Date(ms + 5 * 3600e3); return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; };

/** Everyone's busy ranges on `date`, merged: [{ start, end }] in minutes. */
export function busyOn(result, date, ids = Object.keys(result?.people || {})) {
  const ranges = [];
  ids.forEach((id) => (result?.people?.[id]?.busy || []).forEach((b) => {
    if (b.date !== date) return;
    const s = toMin(b.start);
    const e = b.end === '24:00' ? 24 * 60 : toMin(b.end);
    if (s !== null && e !== null && e > s) ranges.push({ start: s, end: e });
  }));
  const out = [];
  ranges.sort((a, b) => a.start - b.start).forEach((r) => {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  });
  return out;
}

/** Who has an all-day item on `date` (it doesn't block times — it's worth knowing). */
export const allDayOn = (result, date, ids = Object.keys(result?.people || {})) =>
  ids.filter((id) => (result?.people?.[id]?.allDay || []).includes(date));

/**
 * The day's start times, each { start, end, free }: free when the whole
 * `duration` fits between 08:00 and 22:00 without touching anyone's busy time.
 * Today's past times aren't offered.
 */
export function startTimes({ busy = [], date, duration = 60, now = tashkentNow() }) {
  const out = [];
  for (let s = DAY_START; s + duration <= DAY_END; s += STEP) {
    if (date === now.date && s <= now.min) continue;
    if (date < now.date) continue;
    const e = s + duration;
    const free = !busy.some((b) => s < b.end && e > b.start);
    out.push({ start: hhmm(s), end: hhmm(e), free });
  }
  return out;
}

/** How full a day is (0–1, of 08:00–22:00) — the day strip's bar. */
export function dayLoad(busy = []) {
  const mins = busy.reduce((n, b) => n + Math.max(0, Math.min(b.end, DAY_END) - Math.max(b.start, DAY_START)), 0);
  return Math.min(1, mins / (DAY_END - DAY_START));
}

/** "Mon 14" / "Today" / "Tomorrow" for the day strip. */
export function dayChip(date, today) {
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
}
