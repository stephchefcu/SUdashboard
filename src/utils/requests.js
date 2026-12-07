// Requests (asking someone for a meeting or a project) — the UI's pure parts.
// The server decides (functions/requests.js); these only shape what's shown.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** May `user` ask `member`? Someone else, active, with an account (id). */
export const canRequest = (user, member) =>
  !!user?.id && !!member?.id && String(member.uid || member.id) !== String(user.id)
  && (member.status || '') !== 'archived';

/** "Thu 10 Dec · 15:00–15:30" */
export function slotLabel(s) {
  if (!s?.date) return '';
  const d = new Date(`${s.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const time = s.startTime ? ` · ${s.startTime}${s.endTime ? `–${s.endTime}` : ''}` : '';
  return `${d}${time}`;
}

/** The usable slots, as the server reads them (bad dates dropped, at most 3). */
export const slotsOf = (req) => (Array.isArray(req?.slots) ? req.slots : []).slice(0, 3).filter((s) => s && DATE_RE.test(String(s.date || '')));

/**
 * What's wrong with a request form (null = fine): { field: message }.
 * today: YYYY-MM-DD, so times in the past are refused.
 */
export function requestFormErrors({ kind, title, slots = [], dueDate = '' }, today) {
  const errors = {};
  if (!String(title || '').trim()) errors.title = 'Say what it’s about.';
  if (kind === 'meeting') {
    const filled = slots.filter((s) => s?.date);
    if (filled.length === 0) errors.slot0 = 'Offer at least one time.';
    slots.forEach((s, i) => {
      if (!s?.date) return;
      if (s.date < today) errors[`slot${i}`] = 'That day has passed.';
      else if (s.startTime && s.endTime && s.endTime <= s.startTime) errors[`slot${i}`] = 'It ends before it starts.';
    });
  } else if (dueDate && dueDate < today) {
    errors.dueDate = 'That day has passed.';
  }
  return Object.keys(errors).length ? errors : null;
}

/** Pending requests sent to `uid`, newest first. */
export const incomingRequests = (requests = [], uid) =>
  requests.filter((r) => r && String(r.to) === String(uid) && r.status === 'pending');

/** My sent requests worth showing: pending, or decided in the last `days` days. */
export function sentRequests(requests = [], uid, now = Date.now(), days = 14) {
  const since = now - days * 864e5;
  return requests.filter((r) => r && String(r.from) === String(uid) && r.status !== 'cancelled'
    && (r.status === 'pending' || Date.parse(r.decidedAt || '') >= since || (!r.decidedAt && r.createdAt >= since)));
}

/** Where an accepted request's item lives. */
export const resultRoute = (r) => {
  const res = r?.result;
  if (!res?.id) return null;
  return res.col === 'projects' ? `/app/projects/${res.id}` : `/app/${res.col}?open=${res.id}`;
};
