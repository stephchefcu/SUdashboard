// Telegram inline buttons ("✅ I'm going" on events, "🙋 Join" on projects) and
// the decisions behind them. Pure — no Firebase import — so it is unit-tested
// in telegramActions.test.js; index.js does the I/O.
//
// Security model: a button press arrives at telegramWebhook as a
// callback_query. Its callback_data is UNTRUSTED (a modified client can send
// any string), so it only ever names an action + an item id, and every press is
// re-authorised server-side here: the presser is identified by their linked
// Telegram account, must be an active approved member, and may only add or
// remove THEMSELVES on a live item — exactly what firestore.rules allow the
// same member in the app (isSelfRsvp / isSelfJoin).

const { isLiveItem } = require("./scheduling");

// callback_data is limited to 64 bytes: a one-letter action, ':' and the doc id.
const { t, fmtWhen } = require("./i18n");

const ACTIONS = { g: "rsvp", j: "join" };
const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;
const JOINABLE = ["todo", "in-progress", "review"];

/**
 * "g:<eventId>" / "j:<projectId>" -> { action, id };
 * "d:<projectId>:<taskId>" -> { action: 'done', projectId, taskId };
 * null if malformed.
 */
function parseCallbackData(data) {
  const str = String(data || "");
  // "a:<actionId>" — Done on a meeting action item.
  const a = /^a:(.+)$/.exec(str);
  if (a) return ID_RE.test(a[1]) ? { action: "actionDone", id: a[1] } : null;
  const z = /^z:([^:]+):([^:]+)$/.exec(str);
  if (z) return ID_RE.test(z[1]) && ID_RE.test(z[2]) ? { action: "snooze", kind: "task", projectId: z[1], id: z[2] } : null;
  const x = /^x:(.+)$/.exec(str);
  if (x) return ID_RE.test(x[1]) ? { action: "snooze", kind: "action", id: x[1] } : null;
  const d = /^d:([^:]+):([^:]+)$/.exec(str);
  if (d) return ID_RE.test(d[1]) && ID_RE.test(d[2]) ? { action: "done", projectId: d[1], taskId: d[2] } : null;
  const m = /^([gj]):(.+)$/.exec(str);
  if (!m || !ID_RE.test(m[2])) return null;
  return { action: ACTIONS[m[1]], id: m[2] };
}

const shortTitle = (t, n = 28) => {
  const s = String(t || "").replace(/\s+/g, " ").trim() || "this";
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};

/** Is an event something you can still say "I'm going" to? (live and not past) */
function isRsvpOpen(event, todayStr) {
  if (!event || !isLiveItem(event)) return false;
  return !event.date || !todayStr || String(event.date) >= todayStr;
}

/**
 * Inline-keyboard row with an "I'm going" button, or null if not applicable.
 * withTitle names the event on the button (for messages listing several).
 */
function rsvpButton(event, { withTitle = false, lang = "en" } = {}) {
  if (!event || !ID_RE.test(String(event.id || ""))) return null;
  return [{ text: withTitle ? t(lang, "btn.goingTitle", { title: shortTitle(event.title) }) : t(lang, "btn.going"), callback_data: `g:${event.id}` }];
}

/** Inline-keyboard row with a "Join" button for a project, or null. */
function joinButton(project, lang = "en") {
  if (!project || !ID_RE.test(String(project.id || ""))) return null;
  return [{ text: t(lang, "btn.join", { title: shortTitle(project.title) }), callback_data: `j:${project.id}` }];
}

/** Inline-keyboard row with a "Done" button for a task, or null (bad ids / too long). */
function taskDoneButton(projectId, task, lang = "en") {
  const pid = String(projectId || "");
  const tid = String((task && task.id) || "");
  if (!ID_RE.test(pid) || !ID_RE.test(tid)) return null;
  const data = `d:${pid}:${tid}`;
  if (Buffer.byteLength(data) > 64) return null;
  return [{ text: t(lang, "btn.done"), callback_data: data }];
}

/** "⏰ Remind me tomorrow" for a task ("z:<projectId>:<taskId>") or an action item ("x:<id>"), or null. */
function snoozeButton({ projectId, task, action }, lang = "en") {
  const data = action ? `x:${action.id}` : `z:${projectId}:${task && task.id}`;
  const ok = action ? ID_RE.test(String(action.id || "")) : ID_RE.test(String(projectId || "")) && ID_RE.test(String((task && task.id) || ""));
  if (!ok || Buffer.byteLength(data) > 64) return null;
  return [{ text: t(lang, "btn.snooze"), callback_data: data }];
}

/** Wrap rows into Telegram's reply_markup, or undefined when there are none. */
function keyboard(rows) {
  const clean = (rows || []).filter((r) => r && r.length);
  return clean.length ? { inline_keyboard: clean } : undefined;
}

/**
 * May the member behind this Telegram account act at all? Same bar as the
 * rules' isApproved(): an approved (or admin) account that isn't disabled, and
 * a member doc that isn't archived.
 * @returns {string|null} a reason to refuse, or null
 */
function memberDenialReason(member, userRecord) {
  if (!member) return "not-linked";
  if ((member.status || "") === "archived") return "inactive";
  if (!userRecord || userRecord.disabled) return "inactive";
  const c = userRecord.customClaims || {};
  if (c.approved !== true && c.admin !== true) return "inactive";
  return null;
}

/**
 * Decide what a press does. Returns { change, reply } where change is
 *   { field, op: 'add'|'remove' } — the one list update to apply for memberId —
 * or null when nothing should be written; reply is the short text shown to the
 * presser (answerCallbackQuery).
 */
function decidePress({ action, item, memberId, todayStr, lang = "en" }) {
  if (!item) return { change: null, reply: t(lang, "r.gone") };
  if (action === "rsvp") {
    if (!isRsvpOpen(item, todayStr)) return { change: null, reply: t(lang, "r.rsvpClosed") };
    const going = Array.isArray(item.going) && item.going.includes(memberId);
    return going
      ? { change: { field: "going", op: "remove" }, reply: t(lang, "r.notGoing", { title: shortTitle(item.title, 40) }) }
      : { change: { field: "going", op: "add" }, reply: t(lang, "r.going", { title: shortTitle(item.title, 40) }) };
  }
  if (action === "join") {
    if (!JOINABLE.includes(String(item.status || "").toLowerCase())) return { change: null, reply: t(lang, "r.joinClosed") };
    if (Array.isArray(item.assignedMembers) && item.assignedMembers.includes(memberId)) {
      return { change: null, reply: t(lang, "r.alreadyOn") };
    }
    return { change: { field: "assignedMembers", op: "add" }, reply: t(lang, "r.joined", { title: shortTitle(item.title, 40) }) };
  }
  return { change: null, reply: t(lang, "r.unsupported") };
}

const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

/**
 * The all-members "New event" announcement (sent once per event, with an
 * "I'm going" button). Built server-side from the stored event — never from
 * client-supplied text, since it goes to everyone.
 */
function eventAnnouncementText(event, siteUrl, lang = "en") {
  const { heading } = require("./i18n");
  const when = fmtWhen(lang, event.date, event.time, event.endTime);
  const where = [event.city, event.branch].filter(Boolean).join(" · ") || event.location || "";
  return [
    `${heading(lang, "events", "new")}${esc(event.title || "Untitled event")}`,
    when ? `🗓 ${esc(when)}` : "",
    where ? `📍 ${esc(where)}` : "",
    "",
    t(lang, "comingTap"),
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/events${event.id ? `?open=${encodeURIComponent(event.id)}` : ""}`,
  ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n");
}

/** Should this task get its "due tomorrow" reminder now? (once; open; assigned) */
function shouldRemindTask(task, tomorrowStr) {
  return !!task && !!task.assignedTo && !task.dueReminderSentAt
    && String(task.status || "todo").toLowerCase() !== "done"
    && String(task.dueDate || "") === String(tomorrowStr || "-");
}

/** The "due tomorrow" reminder text (escaped), with a dashboard link to the project. */
function taskReminderText(task, project, siteUrl, lang = "en", { snoozed = false } = {}) {
  return [
    snoozed ? t(lang, "remind", { title: esc(task.title || "Untitled task") }) : t(lang, "taskDue", { title: esc(task.title || "Untitled task") }),
    t(lang, "project", { title: esc((project && project.title) || "Project") }),
    snoozed && task.dueDate ? esc(t(lang, "due", { date: fmtWhen(lang, task.dueDate) })) : "",
    "",
    t(lang, "tapDone"),
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/projects/${project && project.id ? project.id : ""}`,
  ].filter((l, i) => l !== "" || i === 3).join("\n");
}

/** Is uid one of the project's people? (uid-only mirror of isPartyTo in the rules) */
function isProjectParty(project, uid) {
  if (!project || !uid) return false;
  return [project.createdBy, project.organizer, project.proposedBy, project.proposedTo].includes(uid)
    || (Array.isArray(project.assignedMembers) && project.assignedMembers.includes(uid));
}

/**
 * Decide a "Done" press on a task. The presser must be its assignee or one of
 * the project's people (the same set firestore.rules let write tasks), the
 * project must be running and the task not already done.
 * @returns {{ done: boolean, reply: string }}
 */
function decideTaskDone({ task, project, memberId, lang = "en" }) {
  if (!task || !project) return { done: false, reply: t(lang, "r.taskGone") };
  if (!JOINABLE.includes(String(project.status || "").toLowerCase())) return { done: false, reply: t(lang, "r.projectInactive") };
  if (String(task.status || "").toLowerCase() === "done") return { done: false, reply: t(lang, "r.alreadyDone") };
  if (task.assignedTo !== memberId && !isProjectParty(project, memberId)) {
    return { done: false, reply: t(lang, "r.taskNotYours") };
  }
  return { done: true, reply: t(lang, "r.markedDone", { title: shortTitle(task.title, 40) }) };
}

/* ---------- Meeting action items ---------- */

/** "✔️ Done" for a meeting action item, or null. */
function actionDoneButton(action, lang = "en") {
  const id = String((action && action.id) || "");
  if (!ID_RE.test(id)) return null;
  return [{ text: t(lang, "btn.done"), callback_data: `a:${id}` }];
}

/** Should this action item get its "due tomorrow" reminder now? */
function shouldRemindAction(action, tomorrowStr) {
  // Sent to a project? The task there gets its own reminder — don't ping twice.
  return !!action && !!action.assignee && !action.dueReminderSentAt && !action.done && !action.taskId
    && String(action.dueDate || "") === String(tomorrowStr || "-");
}

function actionReminderText(action, siteUrl, lang = "en", { snoozed = false } = {}) {
  return [
    snoozed ? t(lang, "remind", { title: esc(action.text || "Action item") }) : t(lang, "actionDue", { text: esc(action.text || "Action item") }),
    t(lang, "fromMeeting", { title: esc(action.meetingTitle || "a meeting") }),
    snoozed && action.dueDate ? esc(t(lang, "due", { date: fmtWhen(lang, action.dueDate) })) : "",
    "",
    t(lang, "tapDone"),
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app`,
  ].filter((l, i) => l !== "" || i === 3).join("\n");
}

/**
 * Decide a "Done" press on an action item: the presser must be its assignee or
 * one of the meeting's people (organizer, proposer, creator) — the same set the
 * rules let edit it, minus attendees, who can still tick it in the app.
 */
function decideActionDone({ action, meeting, memberId, lang = "en" }) {
  if (!action) return { done: false, reply: t(lang, "r.actionGone") };
  if (action.done) return { done: false, reply: t(lang, "r.alreadyDone") };
  const party = meeting && [meeting.organizer, meeting.proposedBy, meeting.createdBy].includes(memberId);
  if (action.assignee !== memberId && !party) {
    return { done: false, reply: t(lang, "r.actionNotYours") };
  }
  return { done: true, reply: t(lang, "r.markedDone", { title: shortTitle(action.text, 40) }) };
}

/** Project progress from its tasks — the same formula ProjectDetail uses. */
function progressFromTasks(tasks) {
  const list = Array.isArray(tasks) ? tasks : [];
  if (list.length === 0) return null;
  return Math.round((list.filter((t) => t && t.status === "done").length / list.length) * 100);
}

/** May this caller trigger the one-time announcement of this event? */
function mayAnnounce(event, callerUid, isAdmin) {
  if (isAdmin) return true;
  if (!event || !callerUid) return false;
  return [event.organizer, event.proposedBy, event.proposedTo, event.createdBy].includes(callerUid)
    || (Array.isArray(event.assignedMembers) && event.assignedMembers.includes(callerUid));
}

const REFUSAL_KEY = { "not-linked": "r.notLinked", inactive: "r.inactive" };
/** The refusal for an unlinked / inactive presser, in their language. */
const refusalReply = (reason, lang = "en") => t(lang, REFUSAL_KEY[reason] || "r.notLinked");
const REFUSAL_REPLY = { "not-linked": refusalReply("not-linked"), inactive: refusalReply("inactive") };

module.exports = {
  parseCallbackData, isRsvpOpen, rsvpButton, joinButton, keyboard, snoozeButton,
  memberDenialReason, decidePress, REFUSAL_REPLY, refusalReply, JOINABLE,
  eventAnnouncementText, mayAnnounce, ID_RE,
  taskDoneButton, shouldRemindTask, taskReminderText, isProjectParty, decideTaskDone, progressFromTasks,
  actionDoneButton, shouldRemindAction, actionReminderText, decideActionDone,
};
