// Pure helpers for the scheduled Telegram jobs (sendReminders, weeklyDigest).
// Dependency-free so they can be unit-tested (see scheduling.test.js).

// Statuses meaning "this is not (or no longer) happening": still awaiting
// approval, turned down, called off, or over. Meetings' "Deny" button sets
// 'cancelled'; events use 'denied'. A missing status is a legacy live item.
const NOT_LIVE_STATUSES = new Set(["proposed", "denied", "cancelled", "archived", "completed"]);

/**
 * Is a meeting / event / project actually on? Reminders and the digest must
 * skip anything that isn't — otherwise members get "meeting tomorrow" for a
 * meeting that was denied or cancelled, or a proposal nobody approved yet.
 */
function isLiveItem(item) {
  const status = String((item && item.status) || "").toLowerCase();
  return !NOT_LIVE_STATUSES.has(status);
}

module.exports = { isLiveItem, NOT_LIVE_STATUSES };
