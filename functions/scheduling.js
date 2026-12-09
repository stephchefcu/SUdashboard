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

/**
 * The status a legacy project / event with none should be given, or null.
 * Everything already reads a missing status as live (the app: 'todo' /
 * 'upcoming'; isLiveItem; isPastLiveEvent), but the app's recent-items queries
 * (src/utils/liveWindow.js) filter on `status`, and a Firestore query never
 * matches a doc without the field. So the nightly finishPastEvents writes the
 * value those readers already assume.
 */
const DEFAULT_STATUS = { projects: "todo", events: "upcoming" };
function missingStatusFill(col, item) {
  if (!item || !DEFAULT_STATUS[col]) return null;
  return item.status ? null : DEFAULT_STATUS[col];
}

/**
 * The progress an open project should store, from its tasks — or null when it
 * already does, has no tasks, is set by hand (progressManual) or isn't open.
 * The app recomputes it on every task change (saveTask / deleteTask), but a
 * project whose tasks never changed since (legacy data) kept an old number, so
 * its card disagreed with its page; the nightly job heals it with this.
 */
function progressToHeal(project, tasks, progressFromTasks) {
  if (!project || project.progressManual) return null;
  if (!["todo", "in-progress"].includes(String(project.status || "").toLowerCase())) return null;
  const progress = progressFromTasks(tasks || []);
  if (progress === null || progress === project.progress) return null;
  return progress;
}

module.exports = { isLiveItem, isPastLiveEvent, missingStatusFill, progressToHeal, NOT_LIVE_STATUSES };
