/**
 * What the app keeps live of each item collection, so a page load doesn't read
 * every project, event, meeting and announcement ever made.
 *
 * "Recent" = everything still open, plus whatever finished in the last
 * HISTORY_DAYS (enough for last month's highlights and 30-day engagement).
 * Older items load only when a screen asks for history (useHistory in
 * DataContext): the "See past …" lists, a profile's numbers, Analytics, the term
 * summary, search, or a link to an old item.
 *
 * Each collection is the union of a few single-field queries (automatic
 * indexes only — CI can't deploy composite ones). A query never matches a doc
 * that lacks its field, so:
 *  - projects / events with no `status` (legacy, read as live everywhere) are
 *    given one by the nightly finishPastEvents (fillMissingStatus in
 *    functions/scheduling.js);
 *  - meetings and announcements are bounded by `date`, which every form sets.
 */

export const HISTORY_DAYS = 70;

/** Tashkent calendar day (YYYY-MM-DD) `days` before `now`. */
export function windowStart(now = Date.now(), days = HISTORY_DAYS) {
  return new Date(now + 5 * 3600e3 - days * 864e5).toISOString().slice(0, 10);
}

/** Statuses that mean "not finished" (a project's 'done' archives itself within the hour). */
export const OPEN_STATUSES = {
  projects: ['proposed', 'todo', 'in-progress', 'review', 'done'],
  events: ['proposed', 'upcoming'],
};

/**
 * The [field, op, value] filters whose union is a collection's recent set.
 * `from` is windowStart(). ISO timestamps (completedAt) compare correctly
 * against a YYYY-MM-DD bound as strings.
 */
export function recentQueries(col, from) {
  switch (col) {
    case 'projects': return [['status', 'in', OPEN_STATUSES.projects], ['completedAt', '>=', from]];
    case 'events': return [['status', 'in', OPEN_STATUSES.events], ['date', '>=', from]];
    case 'meetings': return [['date', '>=', from], ['status', '==', 'proposed']];
    case 'announcements': return [['date', '>=', from], ['pinned', '==', true], ['status', '==', 'proposed']];
    default: throw new Error(`no recent window for ${col}`);
  }
}

export const WINDOWED = ['projects', 'events', 'meetings', 'announcements'];

/**
 * Meetings are private to their people (firestore.rules canSeeMeeting): a
 * member reads only those they organise, proposed, were asked to decide,
 * created or are invited to. Rules aren't filters, so a non-admin can't run the
 * date-window queries above at all — instead these, each one the rules can
 * prove for every result. They're the member's whole meeting list (not a
 * window: there's no history to load later), and small. Admins keep the window.
 */
export function ownMeetingQueries(uid, email) {
  if (!uid) return [];
  const ids = [uid, email].filter(Boolean);
  return [
    ['attendees', 'array-contains-any', ids],
    ['organizer', '==', uid],
    ['proposedBy', '==', uid],
    ['proposedTo', 'in', ids],
    ['createdBy', 'in', ids],
  ];
}

/** The [field, op, value] filters for `col` for this user (see ownMeetingQueries). */
export function liveQueries(col, from, { uid, email, isAdmin } = {}) {
  if (col === 'meetings' && !isAdmin) return ownMeetingQueries(uid, email);
  return recentQueries(col, from);
}

/** The collections a history load opens in full — not meetings for a non-admin, who already has all theirs. */
export function historyCollections(isAdmin) {
  return isAdmin ? WINDOWED : WINDOWED.filter((c) => c !== 'meetings');
}

/**
 * One list from several query results: each doc once (by id), in first-seen
 * order. `full` (the whole collection), once it has arrived, replaces the rest.
 */
export function mergeSources(sources, full) {
  if (full) return full;
  const seen = new Map();
  sources.forEach((list) => (list || []).forEach((d) => { if (d && !seen.has(d.id)) seen.set(d.id, d); }));
  return [...seen.values()];
}
