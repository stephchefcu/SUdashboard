// Which orphaned-account alerts are still live.
//
// syncDirectory re-`set`s `orphan-<uid>-<day>` with a fresh `at` on every run
// (every 5 minutes) while the account stays orphaned, and stops once it's fixed
// — but it never clears the entry. So "still orphaned" = re-stamped recently.
// The window spans a few runs so one slow or failed run doesn't flap the banner.
export const ORPHAN_ALERT_WINDOW_MS = 20 * 60 * 1000;

const toMillis = (at) => {
  if (!at) return NaN;
  if (typeof at.toMillis === 'function') return at.toMillis();
  if (at instanceof Date) return at.getTime();
  return new Date(at).getTime();
};

/**
 * @param {Object[]} entries   auditLog docs with action 'orphaned_account_detected'
 * @param {Set<string>} hideUids  uids that now have a member doc, or were just resolved here
 * @param {number} now          epoch ms
 * @returns {{uid: string, name: ?string, details: ?string, at: number}[]} one per uid, newest first
 */
export function activeOrphanAlerts(entries, hideUids, now, windowMs = ORPHAN_ALERT_WINDOW_MS) {
  const byUid = new Map();
  for (const e of entries || []) {
    const uid = e?.targetUid;
    if (!uid || hideUids.has(uid)) continue;
    const at = toMillis(e.at);
    if (!(now - at <= windowMs)) continue;   // also drops NaN (pending serverTimestamp)
    const prev = byUid.get(uid);
    if (!prev || at > prev.at) byUid.set(uid, { uid, name: e.targetName || null, details: e.details || null, at });
  }
  return [...byUid.values()].sort((a, b) => b.at - a.at);
}
