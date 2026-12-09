// Suggestions ("ideas"): what an admin can say back, and what the author sees.
// Pure. Private: only the author and admins read a suggestion (firestore.rules).
// The server's twin of the statuses is in functions/ideas.js (a test compares them).

export const IDEA_STATUSES = [
  { key: 'new', label: 'New' },
  { key: 'reviewing', label: 'Looking at it' },
  { key: 'planned', label: 'Planned' },
  { key: 'done', label: 'Done' },
  { key: 'not-now', label: 'Not now' },
];
const LABEL = Object.fromEntries(IDEA_STATUSES.map((s) => [s.key, s.label]));

/** 'new' for the old 'pending' and for none. */
export const ideaStatus = (s) => (s && LABEL[s.status] ? s.status : 'new');
export const ideaStatusLabel = (s) => LABEL[ideaStatus(s)];

/** Has an admin answered since the author last looked? (notificationState.ideasSeen) */
export function hasNewAnswer(s, ideasSeen = {}) {
  const at = Date.parse(s?.answeredAt || '');
  return Number.isFinite(at) && at > (Number(ideasSeen?.[s.id]) || 0);
}

/** Where "It led to" goes. */
export const outcomeRoute = (o) => {
  if (!o || !o.id) return null;
  if (o.col === 'projects') return `/app/projects/${encodeURIComponent(o.id)}`;
  if (o.col === 'events') return `/app/events?open=${encodeURIComponent(o.id)}`;
  return null;
};
