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
const ACTIONS = { g: "rsvp", j: "join" };
const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;
const JOINABLE = ["todo", "in-progress", "review"];

/** "g:<eventId>" / "j:<projectId>" -> { action, id }, or null if malformed. */
function parseCallbackData(data) {
  const m = /^([gj]):(.+)$/.exec(String(data || ""));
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
function rsvpButton(event, { withTitle = false } = {}) {
  if (!event || !ID_RE.test(String(event.id || ""))) return null;
  return [{ text: withTitle ? `✅ Going: ${shortTitle(event.title)}` : "✅ I'm going", callback_data: `g:${event.id}` }];
}

/** Inline-keyboard row with a "Join" button for a project, or null. */
function joinButton(project) {
  if (!project || !ID_RE.test(String(project.id || ""))) return null;
  return [{ text: `🙋 Join: ${shortTitle(project.title)}`, callback_data: `j:${project.id}` }];
}

/** Wrap rows into Telegram's reply_markup, or undefined when there are none. */
function keyboard(rows) {
  const clean = (rows || []).filter(Boolean);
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
function decidePress({ action, item, memberId, todayStr }) {
  if (!item) return { change: null, reply: "That's no longer available." };
  if (action === "rsvp") {
    if (!isRsvpOpen(item, todayStr)) return { change: null, reply: "This event isn't open for RSVPs any more." };
    const going = Array.isArray(item.going) && item.going.includes(memberId);
    return going
      ? { change: { field: "going", op: "remove" }, reply: `OK — you're no longer going to ${shortTitle(item.title, 40)}.` }
      : { change: { field: "going", op: "add" }, reply: `✅ You're going to ${shortTitle(item.title, 40)}!` };
  }
  if (action === "join") {
    if (!JOINABLE.includes(String(item.status || "").toLowerCase())) return { change: null, reply: "This project isn't open to join right now." };
    if (Array.isArray(item.assignedMembers) && item.assignedMembers.includes(memberId)) {
      return { change: null, reply: "You're already on this project 👍" };
    }
    return { change: { field: "assignedMembers", op: "add" }, reply: `🙋 You joined ${shortTitle(item.title, 40)}!` };
  }
  return { change: null, reply: "Sorry, that button isn't supported." };
}

const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

/**
 * The all-members "New event" announcement (sent once per event, with an
 * "I'm going" button). Built server-side from the stored event — never from
 * client-supplied text, since it goes to everyone.
 */
function eventAnnouncementText(event, siteUrl) {
  const when = [event.date, event.time ? `${event.time}${event.endTime ? `–${event.endTime}` : ""}` : ""].filter(Boolean).join(" · ");
  const where = [event.city, event.branch].filter(Boolean).join(" · ") || event.location || "";
  return [
    `📅 <b>New event:</b> ${esc(event.title || "Untitled event")}`,
    when ? `🗓 ${esc(when)}` : "",
    where ? `📍 ${esc(where)}` : "",
    "",
    "Coming? Tap the button below so the organisers know 👇",
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/events`,
  ].filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n");
}

/** May this caller trigger the one-time announcement of this event? */
function mayAnnounce(event, callerUid, isAdmin) {
  if (isAdmin) return true;
  if (!event || !callerUid) return false;
  return [event.organizer, event.proposedBy, event.proposedTo, event.createdBy].includes(callerUid)
    || (Array.isArray(event.assignedMembers) && event.assignedMembers.includes(callerUid));
}

const REFUSAL_REPLY = {
  "not-linked": "Link your Telegram first: open the dashboard → your profile → Connect Telegram.",
  inactive: "Your account isn't active, so this button can't be used.",
};

module.exports = {
  parseCallbackData, isRsvpOpen, rsvpButton, joinButton, keyboard,
  memberDenialReason, decidePress, REFUSAL_REPLY, JOINABLE,
  eventAnnouncementText, mayAnnounce, ID_RE,
};
