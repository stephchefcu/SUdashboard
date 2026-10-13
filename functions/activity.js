// Member activity summary — shared by the admin-only memberActivity callable
// (Analytics → Member activity) and scripts/activityReport.js. Pure: no
// Firebase imports; unit-tested in scripts/lib/activity.test.mjs.
//
// Why lastRefreshTime: the Firebase console's "Signed in" column is the last
// time someone typed their password. The app keeps members signed in, so a
// daily user can still show a months-old date there. lastRefreshTime (when
// their session last refreshed its token — i.e. they had the app open) is the
// real "last active", and the console doesn't show it.

const DAY = 24 * 3600 * 1000;

/**
 * @param {Array<{uid, creationTime, lastSignInTime, lastRefreshTime, disabled, claims}>} users
 * @param {Map<string, {name, department, status, telegramChatId}>} members by uid
 * @param {number} now ms
 */
function summarizeActivity(users, members, now = Date.now()) {
  const rows = users
    .filter((u) => !u.disabled && (u.claims?.approved === true || u.claims?.admin === true))
    .map((u) => {
      const m = members.get(u.uid) || {};
      const created = Date.parse(u.creationTime) || 0;
      const last = Math.max(Date.parse(u.lastRefreshTime) || 0, Date.parse(u.lastSignInTime) || 0, created);
      return {
        uid: u.uid,
        name: m.name || '(no member doc)',
        department: m.department || '—',
        archived: (m.status || '') === 'archived',
        telegram: !!m.telegramChatId,
        lastActive: last,
        daysSinceActive: Math.floor((now - last) / DAY),
        // Never came back: no activity more than a day after the account was
        // made — judged only once the account is a week old, so someone who
        // signed up today isn't flagged before they've had a chance to return.
        neverReturned: last - created < DAY && now - created >= 7 * DAY,
      };
    })
    .filter((r) => !r.archived)
    .sort((a, b) => b.lastActive - a.lastActive);

  const count = (f) => rows.filter(f).length;
  return {
    rows,
    totals: {
      members: rows.length,
      active7: count((r) => r.daysSinceActive < 7),
      active30: count((r) => r.daysSinceActive < 30),
      neverReturned: count((r) => r.neverReturned),
      telegramLinked: count((r) => r.telegram),
    },
  };
}

module.exports = { summarizeActivity };
