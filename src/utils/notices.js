// Dashboard notices — the app's side of functions/noticeBoard.js (isNoticeLive
// must agree; notices.test.js compares them). Pure.

export const NOTICE_TONES = [
  { key: 'important', label: 'Important' },
  { key: 'info', label: 'Info' },
];

const ms = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  if (typeof v.toMillis === 'function') return v.toMillis();
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
};

/** Showing now: started (no start = since it was made) and not ended. */
export function isNoticeLive(n, now = Date.now()) {
  if (!n || !n.title) return false;
  const start = ms(n.startsAt) ?? ms(n.createdAt) ?? 0;
  const end = ms(n.endsAt);
  return start <= now && (end == null || end > now);
}

/** 'live' | 'scheduled' | 'ended' — for the admin's list. */
export function noticeState(n, now = Date.now()) {
  if (isNoticeLive(n, now)) return 'live';
  const start = ms(n?.startsAt) ?? 0;
  return start > now ? 'scheduled' : 'ended';
}

/** What everyone sees now: live ones, important first, then newest. */
export function liveNotices(list = [], now = Date.now()) {
  return (Array.isArray(list) ? list : [])
    .filter((n) => isNoticeLive(n, now))
    .sort((a, b) => (a.tone === 'important' ? 0 : 1) - (b.tone === 'important' ? 0 : 1)
      || (ms(b.startsAt) ?? 0) - (ms(a.startsAt) ?? 0));
}

/** The next moment the set of live notices changes (a start or an end), or null. */
export function nextNoticeChange(list = [], now = Date.now()) {
  let next = null;
  for (const n of Array.isArray(list) ? list : []) {
    for (const t of [ms(n?.startsAt), ms(n?.endsAt)]) {
      if (t != null && t > now && (next == null || t < next)) next = t;
    }
  }
  return next;
}

/** A <input type="datetime-local"> value (the browser's local time) ↔ ISO. */
export const toLocalInput = (iso) => {
  const t = ms(iso);
  if (t == null) return '';
  const d = new Date(t);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);

/** "Until Fri 12 Dec, 18:00" / "Until removed". */
export function untilLabel(n) {
  const end = ms(n?.endsAt);
  if (end == null) return 'Until an admin removes it';
  const d = new Date(end);
  return `Until ${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}
export function startLabel(n) {
  const t = ms(n?.startsAt);
  if (t == null) return '';
  const d = new Date(t);
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}
