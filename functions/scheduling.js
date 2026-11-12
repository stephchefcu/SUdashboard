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

/**
 * Is this event over and still marked live, i.e. due to be finished
 * (archived) automatically? Its date (Tashkent YYYY-MM-DD) is before `today`
 * and it's upcoming (or a legacy event with no status). Proposals, denied and
 * already-finished events are left alone, as are events without a date.
 */
function isPastLiveEvent(event, today) {
  if (!event || typeof event.date !== "string" || !event.date) return false;
  const status = String(event.status || "upcoming").toLowerCase();
  return status === "upcoming" && event.date < today;
}

module.exports = { isLiveItem, isPastLiveEvent, NOT_LIVE_STATUSES };
