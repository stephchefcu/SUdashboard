// The bot's two-way features: approving proposals, replying to chats, /idea and
// /thanks, meeting check-in, new action items, and posting to the SU group.
// Pure — no Firebase import — so the decisions are unit-tested
// (telegramBot.test.js); index.js does the I/O.
//
// Same security model as telegramActions.js: a button's callback_data and a
// command's text are UNTRUSTED. They only name an action and an item; who may
// do it is re-decided here from the stored item and the presser's own linked
// account (looked up by their Telegram id, never by anything in the payload).

const { isLiveItem } = require("./scheduling");
const { t: tr, langOf, LANGS, LANG_NAME, fmtDate, fmtWhen } = require("./i18n");
const chat = require("./chat");

const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;

/** Where the user guide lives (public/SU-Dashboard-Guide.pdf on the website). */
const GUIDE_PATH = "/SU-Dashboard-Guide.pdf";
const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
const lc = (s) => String(s == null ? "" : s).trim().toLowerCase();

/* ---------- Commands ---------- */

/** "/thanks@su_bot  @bek great job" -> { cmd: "thanks", args: "@bek great job" }, or null. */
function parseCommand(text) {
  const m = /^\/([a-z]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/i.exec(String(text || "").trim());
  return m ? { cmd: m[1].toLowerCase(), args: (m[2] || "").trim() } : null;
}

const HELP_TEXT = [
  "🤖 <b>What I can do</b>",
  "",
  "/idea <i>your idea</i> — send a suggestion to the admins",
  "/thanks @username <i>message</i> — thank a teammate (or use their name)",
  "/today — what's due and on today",
  "/guide — the user guide (PDF)",
  "/morning off · /morning on — the 8:00 morning message",
  "/settings — choose what I send you",
  "",
  "💬 <b>Reply</b> to a chat notification to answer in that chat.",
  "✅ Buttons under my messages work straight from here: I'm going, Join, Done, Approve…",
  "/stop — stop all notifications",
].join("\n");

const BOT_COMMANDS = [
  { command: "idea", description: "Send a suggestion to the admins" },
  { command: "thanks", description: "Thank a teammate: /thanks @username message" },
  { command: "today", description: "What's due and on today" },
  { command: "morning", description: "Morning message: /morning on or /morning off" },
  { command: "settings", description: "Choose what the bot sends you" },
  { command: "guide", description: "The user guide (PDF)" },
  { command: "help", description: "What this bot can do" },
  { command: "stop", description: "Stop notifications" },
];

// The "/" menu in groups (department groups: deptGroups.js).
const GROUP_COMMANDS = [
  { command: "today", description: "What's due and on today in the department" },
  { command: "week", description: "The department's week ahead" },
  { command: "tasks", description: "The department's open tasks" },
  { command: "task", description: "Reply to a message with /task to make it a task" },
  { command: "setup", description: "Set me up for this group (department head or admin)" },
  { command: "settings", description: "Change what I post here (department head or admin)" },
];

/* ---------- 1. Approve / deny proposals ---------- */

const COL_CODE = { projects: "p", events: "e", meetings: "m", announcements: "n" };
const CODE_COL = { p: "projects", e: "events", m: "meetings", n: "announcements" };
// The same statuses the app's Approve / Deny buttons set.
const LIVE_STATUS = { projects: "todo", events: "upcoming", meetings: "upcoming", announcements: "published" };
const DENY_STATUS = { projects: "denied", events: "denied", meetings: "cancelled", announcements: "denied" };
const NOUN = { projects: "project", events: "event", meetings: "meeting", announcements: "announcement" };

/** "✅ Approve" / "❌ Deny" row for a proposal, or null. */
function approvalButtons(col, item, lang = "en") {
  const c = COL_CODE[col];
  if (!c || !item || !ID_RE.test(String(item.id || ""))) return null;
  return [
    { text: tr(lang, "btn.approve"), callback_data: `y:${c}:${item.id}` },
    { text: tr(lang, "btn.deny"), callback_data: `n:${c}:${item.id}` },
  ];
}

/**
 * Should this recipient's copy of a proposal notice carry Approve / Deny?
 * Display only — a press is re-authorised in decideApproval with the presser's
 * real claims. The routed manager (not for announcements) or an admin, never
 * the proposer.
 */
function showApprovalButtons(col, item, recipientId, recipientDoc) {
  if (!item || lc(item.status) !== "proposed" || !recipientId) return false;
  if (recipientId === item.proposedBy) return false;
  if (recipientDoc && recipientDoc.isAdmin === true) return true;
  return col !== "announcements" && recipientId === item.proposedTo;
}

/**
 * Decide an Approve / Deny press. isAdmin comes from the presser's custom
 * claims. Mirrors canApproveProposal(): an admin, or the routed manager —
 * announcements are admins only, as in the rules.
 * @returns {{ status: string|null, reply: string }}
 */
function decideApproval({ col, item, approve, memberId, isAdmin }) {
  if (!LIVE_STATUS[col]) return { status: null, reply: "Sorry, that button isn't supported." };
  if (!item) return { status: null, reply: "That proposal no longer exists." };
  if (lc(item.status) !== "proposed") return { status: null, reply: "Already decided — nothing changed." };
  const routed = col !== "announcements" && !!item.proposedTo && item.proposedTo === memberId;
  if (!isAdmin && !routed) return { status: null, reply: "Only the manager it was sent to — or an admin — can decide this." };
  if (!isAdmin && item.proposedBy === memberId) return { status: null, reply: "You can't decide your own proposal." };
  const title = clip(item.title || item.name || NOUN[col], 40);
  return approve
    ? { status: LIVE_STATUS[col], reply: `✅ Approved “${title}”.` }
    : { status: DENY_STATUS[col], reply: `❌ Declined “${title}”.` };
}

/** Message to the proposer once someone decided from Telegram. */
function approvalResultText({ col, item, approved, deciderName, siteUrl, route }) {
  const what = `${NOUN[col] || "proposal"} proposal <b>${esc(clip(item.title || item.name || "", 80))}</b>`;
  const who = esc(clip(deciderName || "your manager", 40));
  return `${approved ? "✅ Your" : "❌ Your"} ${what} was ${approved ? "approved" : "not approved"} by ${who}.`
    + `\n\n🔗 <b>Open in dashboard</b>\n${siteUrl}${route}`;
}

/* ---------- 2. Replies to chat notifications ---------- */

const REPLY_MAP_TTL_MS = 30 * 24 * 3600e3;

/**
 * May this member post into the chat they're replying to? The map entry must
 * be theirs and recent, and they must (still) be in the chat — the same set
 * canUseChat() in the rules allows — or an admin.
 */
function chatReplyDenial({ mapEntry, kind, item, member, isAdmin, now }) {
  if (!mapEntry || !member || mapEntry.member !== member.id) return "unknown";
  if (!mapEntry.at || now - mapEntry.at > REPLY_MAP_TTL_MS) return "old";
  if (!item || !chat.CHAT_KINDS.has(kind)) return "gone";
  if (isAdmin) return null;
  const emailToId = new Map(member.email ? [[lc(member.email), member.id]] : []);
  return chat.chatMemberIds(kind, item, emailToId).includes(member.id) ? null : "not-member";
}

const CHAT_REPLY_REFUSAL = {
  unknown: "To answer in a chat, reply to one of my chat notifications.",
  old: "That chat notification is too old to reply to — open the chat in the dashboard instead.",
  gone: "That chat no longer exists.",
  "not-member": "You're no longer part of that chat.",
};

/** The chat message a Telegram reply becomes (createdAt is added by the caller). */
function chatReplyMessage(member, text) {
  return {
    author: member.id,
    authorName: clip(member.name || "Member", 100),
    text: String(text || "").trim().slice(0, 2000),
    mentions: [],
    via: "telegram",
  };
}

/* ---------- 5. /idea and /thanks ---------- */

/** The suggestion a "/idea …" creates, shaped like the app's (Suggestions.jsx). */
function ideaSuggestion(member, text, nowMs) {
  const body = String(text || "").trim().slice(0, 2000);
  const firstLine = body.split(/\n/)[0];
  return {
    id: `sug-${nowMs}`,
    name: member.name || "Member",
    email: member.email || "No email",
    author: member.id,
    title: clip(firstLine, 80),
    message: body,
    photo: "",
    date: new Date(nowMs).toISOString(),
    status: "pending",
    via: "telegram",
  };
}

const handleOf = (t) => lc(String(t || "").replace(/^@/, "").replace(/^https?:\/\/t\.me\//i, ""));

/**
 * Who does "/thanks …" mean? "@handle rest" matches the Telegram username on
 * the member's profile; otherwise the longest leading run of words that is a
 * member's full name, or a single word that is someone's first name.
 * Active, named members only, never the sender.
 * @returns {{ candidates: object[], message: string }}
 */
function findThanksTarget(members, args, selfId) {
  const people = (members || []).filter((m) => m && m.id !== selfId && lc(m.status) !== "archived" && String(m.name || "").trim());
  const words = String(args || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { candidates: [], message: "" };
  if (words[0].startsWith("@")) {
    const h = handleOf(words[0]);
    return { candidates: h ? people.filter((m) => m.telegram && handleOf(m.telegram) === h) : [], message: words.slice(1).join(" ") };
  }
  for (let k = Math.min(4, words.length); k >= 1; k -= 1) {
    const name = lc(words.slice(0, k).join(" ").replace(/[,:;!.]+$/, ""));
    let found = people.filter((m) => lc(m.name) === name);
    // "/thanks Shahnoza" finds "Anvarova Shahnoza" too: any one word of the name.
    if (!found.length && k === 1) found = people.filter((m) => String(m.name || "").split(/\s+/).some((w) => lc(w) === name));
    if (found.length) return { candidates: found.slice(0, 5), message: words.slice(k).join(" ") };
  }
  return { candidates: [], message: "" };
}

/** A general thanks from `from` to `to`, shaped like the app's sendKudos. */
function thanksKudos(from, to, message, dayKey) {
  return {
    id: `${from.id}_${to.id}_general_${dayKey}`,
    data: {
      from: from.id, fromName: clip(from.name || from.email || "A teammate", 100),
      to: to.id, kind: "general", itemId: dayKey, itemTitle: "",
      message: String(message || "").trim().slice(0, 280), via: "telegram",
    },
  };
}

/** "Which Ali?" buttons, one per candidate. */
function thanksPickButtons(candidates) {
  return (candidates || []).filter((m) => ID_RE.test(String(m.id || ""))).slice(0, 5)
    .map((m) => [{ text: `🙏 ${clip(m.name, 30)}${m.department ? ` · ${clip(m.department, 20)}` : ""}`, callback_data: `t:${m.id}` }]);
}

/* ---------- 6. Meeting check-in, new action items ---------- */

/** Meeting start as epoch ms (Tashkent local date + "HH:mm"). */
const tashkentTime = (dateStr, timeStr) => (dateStr ? new Date(`${dateStr}T${timeStr || "00:00"}:00+05:00`).getTime() : NaN);
const CHECKIN_AHEAD_MS = 20 * 60e3;
const CHECKIN_OPEN_BEFORE_MS = 30 * 60e3;
const CHECKIN_OPEN_AFTER_MS = 3 * 3600e3;

/** Send the "I'm here" prompt now? Live, has a start time, starts within 20 minutes, not sent yet. */
function shouldSendCheckIn(meeting, nowMs) {
  if (!meeting || meeting.checkInSentAt || !isLiveItem(meeting) || !meeting.startTime) return false;
  const t = tashkentTime(meeting.date, meeting.startTime);
  return !isNaN(t) && t > nowMs && t - nowMs <= CHECKIN_AHEAD_MS;
}

const meetingPeople = (m) => [...new Set([...(Array.isArray(m.attendees) ? m.attendees : []), m.organizer].filter((x) => typeof x === "string" && x))];

function checkInButton(meeting, lang = "en") {
  return meeting && ID_RE.test(String(meeting.id || "")) ? [{ text: tr(lang, "btn.here"), callback_data: `h:${meeting.id}` }] : null;
}

/** "🙅 Can't come" on a meeting reminder / check-in ("k:<meetingId>"), or null. */
function cantComeButton(meeting, lang = "en") {
  return meeting && ID_RE.test(String(meeting.id || "")) ? [{ text: tr(lang, "btn.cantCome"), callback_data: `k:${meeting.id}` }] : null;
}

/**
 * Decide a "Can't come" press: an attendee (the organiser runs it) of a live
 * meeting that hasn't ended. The only effect is a note to the organiser.
 */
function decideCantCome({ meeting, memberId, nowMs }) {
  if (!meeting || !isLiveItem(meeting)) return { ok: false, reply: "rep.gone" };
  if (!(Array.isArray(meeting.attendees) && meeting.attendees.includes(memberId)) || meeting.organizer === memberId) {
    return { ok: false, reply: "rep.notInvited" };
  }
  const end = tashkentTime(meeting.date, meeting.endTime || meeting.startTime || "23:59");
  if (!isNaN(end) && nowMs > end) return { ok: false, reply: "rep.gone" };
  return { ok: true, reply: "rep.toldOrganiser" };
}

/** The note the organiser gets. */
function cantComeNote(lang, memberName, meeting, siteUrl) {
  return tr(lang, "cantComeNote", {
    name: esc(clip(memberName || "A member", 40)), title: esc(clip(meeting.title || "Meeting", 80)),
    when: esc(fmtWhen(lang, meeting.date, meeting.startTime)),
  }) + `\n\n🔗 <b>Open in dashboard</b>\n${siteUrl}/app/meetings?open=${encodeURIComponent(meeting.id)}`;
}

/** "Meeting tomorrow" (the 24 h reminder). */
function meetingReminderText(m, siteUrl, lang = "en") {
  return [
    tr(lang, "meetingTomorrow", { title: esc(clip(m.title || "Meeting", 80)) }),
    `🗓 ${esc(fmtWhen(lang, m.date, m.startTime, m.endTime))}`,
    m.location ? `📍 ${esc(clip(m.location, 80))}` : "",
    "",
    tr(lang, "cantComeHint"),
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/meetings?open=${encodeURIComponent(m.id)}`,
  ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n");
}

function checkInText(meeting, siteUrl, lang = "en") {
  return [
    tr(lang, "checkIn", { time: esc(meeting.startTime), title: esc(clip(meeting.title || "Meeting", 80)) }),
    meeting.location ? `📍 ${esc(clip(meeting.location, 80))}` : "",
    "",
    tr(lang, "checkInTap"),
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/meetings?open=${encodeURIComponent(meeting.id)}`,
  ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n");
}

/** Decide an "I'm here" press: an attendee or the organiser, from 30 min before to 3 h after the start. */
function decideCheckIn({ meeting, memberId, nowMs }) {
  if (!meeting || !isLiveItem(meeting)) return { add: false, reply: "This meeting isn't on any more." };
  if (!meetingPeople(meeting).includes(memberId)) return { add: false, reply: "You're not on this meeting's list." };
  const t = tashkentTime(meeting.date, meeting.startTime);
  if (isNaN(t) || nowMs < t - CHECKIN_OPEN_BEFORE_MS || nowMs > t + CHECKIN_OPEN_AFTER_MS) {
    return { add: false, reply: "Check-in is only open around the meeting's start." };
  }
  if (Array.isArray(meeting.present) && meeting.present.includes(memberId)) return { add: false, reply: "You're already checked in 👍" };
  return { add: true, reply: `✅ Checked in to ${clip(meeting.title || "the meeting", 40)}.` };
}

/**
 * Tell the assignee about a NEW action item? Only for the caller's own, fresh
 * action, assigned to someone else, not done, not sent to a project.
 */
function shouldNotifyAssignment({ action, callerId, nowMs }) {
  if (!action || action.createdBy !== callerId || !action.assignee || action.assignee === callerId) return false;
  if (action.done || action.taskId) return false;
  const at = Date.parse(action.createdAt || "");
  return !isNaN(at) && nowMs - at >= -60e3 && nowMs - at <= 10 * 60e3;
}

function actionAssignedText(action, creatorName, siteUrl, lang = "en") {
  return [
    tr(lang, "newAction", { text: esc(clip(action.text, 200)) }),
    tr(lang, "fromMeeting", { title: esc(clip(action.meetingTitle || "a meeting", 80)) }),
    action.dueDate ? esc(tr(lang, "due", { date: fmtDate(lang, action.dueDate) })) : "",
    creatorName ? tr(lang, "addedBy", { name: esc(clip(creatorName, 40)) }) : "",
    "",
    tr(lang, "tapDone"),
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/meetings${action.meetingId ? `?open=${encodeURIComponent(action.meetingId)}` : ""}`,
  ].filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== "")).join("\n");
}

/* ---------- 7. The SU group ---------- */

const isGroupChat = (c) => !!c && (c.type === "group" || c.type === "supergroup");

/** Post to the group? Linked, the kind switched on (missing = on), and a chat id. */
function groupTarget(settings, state, kind) {
  if (!settings || settings.linked !== true || !state || !state.chatId) return null;
  if (settings[kind] === false) return null;
  return String(state.chatId);
}

function groupAnnouncementText(a, siteUrl) {
  const body = clip(a.content || a.message, 600);
  return [
    `📣 <b>${esc(clip(a.title || "Announcement", 120))}</b>`,
    body ? `\n${esc(body)}` : "",
    `\n🔗 <b>Open in dashboard</b>\n${siteUrl}/app/announcements?open=${encodeURIComponent(a.id)}`,
  ].filter(Boolean).join("\n");
}

/** May this caller trigger the group post of this announcement? Its author or an admin. */
function mayPostAnnouncement(a, callerUid, isAdmin) {
  if (!a || lc(a.status || "published") !== "published") return false;
  return isAdmin || [a.author, a.proposedBy, a.createdBy].includes(callerUid);
}


/* ---------- Notification settings (members.notify; missing = on) ---------- */

const NOTIFY_KINDS = [
  { key: "events", label: "New events" },
  { key: "announcements", label: "Notices from admins" },
  { key: "chats", label: "Chat messages" },
  { key: "reminders", label: "Reminders and meeting notes" },
  { key: "digest", label: "Weekly digest and monthly highlights" },
  { key: "social", label: "Thanks and birthdays" },
];
const NOTIFY_KEYS = new Set([...NOTIFY_KINDS.map((k) => k.key), "morning"]);

/**
 * Does this member want this kind of Telegram message? Missing = yes. The
 * morning message keeps its own field (members.morningBrief). Things that need
 * the member (approvals, their action items, applications for admins) aren't a
 * kind: they always go.
 */
function wants(member, kind) {
  if (!member) return false;
  if (kind === "morning") return member.morningBrief !== false;
  return !(member.notify && member.notify[kind] === false);
}

const SETTINGS_TEXT = tr("en", "s.text");
const settingsText = (member) => tr(langOf(member), "s.text");

/** One row per kind (tap = on/off), then the language: three buttons, ✓ on the current one. */
function settingsKeyboard(member) {
  const lang = langOf(member);
  const row = (key) => {
    const on = wants(member, key);
    return [{ text: `${on ? "🔔" : "🔕"} ${tr(lang, `s.${key}`)}: ${tr(lang, on ? "s.on" : "s.off")}`, callback_data: `s:${key}` }];
  };
  const langs = LANGS.map((l) => ({ text: `${l === lang ? "✓ " : ""}${LANG_NAME[l]}`, callback_data: `l:${l}` }));
  return { inline_keyboard: [...NOTIFY_KINDS.map((k) => row(k.key)), row("morning"), langs] };
}

/** The patch that flips one setting. */
function toggleSetting(member, key) {
  if (key === "morning") return { morningBrief: !wants(member, "morning") };
  return { [`notify.${key}`]: !wants(member, key) };
}

/* ---------- Applications from Telegram (admins) ---------- */

function applicationButtons(uid) {
  if (!ID_RE.test(String(uid || ""))) return null;
  return { inline_keyboard: [[{ text: "✅ Approve", callback_data: `A:${uid}` }, { text: "❌ Reject", callback_data: `B:${uid}` }]] };
}

/** Second step, so a stray tap never approves or rejects anyone. */
function applicationConfirm(uid, approve) {
  return { inline_keyboard: [
    [{ text: approve ? "✅ Yes, approve as Member" : "❌ Yes, reject", callback_data: `${approve ? "C" : "D"}:${uid}` }],
    [{ text: "↩️ Back", callback_data: `E:${uid}` }],
  ] };
}

/**
 * The member profile an approval from Telegram creates: the same allowlist as
 * the website's buildApprovedMemberData (never `...app`: the applicant wrote
 * it), role "Member" (Admin is the owner's call, on the website), a
 * department only if it still exists, a manager only if still active.
 */
function memberDataFromApplication(app, deptNames, activeIds) {
  const a = app || {};
  const t = (v) => (v == null ? "" : String(v).trim());
  const list = (v) => (Array.isArray(v) ? v : t(v) ? t(v).split(",").map((x) => x.trim()).filter(Boolean) : []);
  const email = t(a.email);
  return {
    name: t(a.name), email, username: email.split("@")[0].toLowerCase(),
    department: deptNames.includes(a.department) ? a.department : "",
    role: "Member", phone: t(a.phone), faculty: t(a.faculty),
    reportsTo: a.reportsTo && activeIds.includes(a.reportsTo) ? a.reportsTo : null,
    skills: list(a.skills), telegram: t(a.telegram), city: t(a.city), branch: t(a.branch),
    birthDate: t(a.birthDate), currentSchool: t(a.currentSchool), dreamUniversity: t(a.dreamUniversity),
    major: t(a.major) || t(a.faculty), interests: Array.isArray(a.interests) ? a.interests : [],
    socialLinks: a.socialLinks && typeof a.socialLinks === "object" ? a.socialLinks : { linkedin: "", instagram: "" },
    avatar: t(a.avatar), joinDate: t(a.joinDate) || t(a.date).slice(0, 10) || new Date().toISOString().slice(0, 10),
  };
}

/* ---------- Event reminder, 2 hours before ---------- */

function shouldRemindEvent(event, nowMs) {
  if (!event || event.reminder2hSentAt || !isLiveItem(event) || !event.date || !event.time) return false;
  const t = tashkentTime(event.date, event.time);
  return !isNaN(t) && t > nowMs && t - nowMs <= 2 * 3600e3;
}

const placeOf = (event) => [event.location, event.branch, event.city].filter(Boolean).join(", ");

/** "🗺 Map" (a Google Maps search for the place), or null. */
function mapButton(event, lang = "en") {
  const place = placeOf(event || {});
  return place ? [{ text: tr(lang, "btn.map"), url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}` }] : null;
}

function eventReminderText(event, siteUrl, lang = "en") {
  const place = placeOf(event);
  return [
    tr(lang, "eventSoon", { time: esc(event.time), title: esc(clip(event.title || "Event", 80)) }),
    place ? `📍 ${esc(clip(place, 120))}` : "",
    "",
    `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/events?open=${encodeURIComponent(event.id)}`,
  ].filter((l, i, arr) => l !== "" || (i > 0 && arr[i - 1] !== "")).join("\n");
}

/* ---------- Meeting minutes ---------- */

/**
 * Send the minutes now? Once per meeting, only for meetings that ended in the
 * last 3 days: when it's marked completed, or (if nobody marks it) 2 hours
 * after it ended.
 */
function shouldSendMinutes(meeting, nowMs) {
  if (!meeting || meeting.minutesSentAt) return false;
  const st = lc(meeting.status || "upcoming");
  if (["proposed", "cancelled", "denied"].includes(st)) return false;
  // Only meetings of the last 3 days: never a burst of minutes for old ones.
  const end = tashkentTime(meeting.date, meeting.endTime || meeting.startTime || "00:00");
  if (isNaN(end) || nowMs - end > 3 * 864e5) return false;
  return st === "completed" || nowMs - end >= 2 * 3600e3;
}

function minutesText(meeting, mine, otherCount, siteUrl, lang = "en") {
  const notes = clip(meeting.notes, 1200);
  return [
    tr(lang, "minutes", { title: esc(clip(meeting.title || "Meeting", 80)), date: esc(fmtDate(lang, meeting.date || "")) }),
    notes ? `\n${esc(notes)}` : "",
    mine.length ? `\n${tr(lang, "yourActions")}\n${mine.map((a) => `• ${esc(clip(a.text, 120))}${a.dueDate ? ` (${esc(tr(lang, "due", { date: fmtDate(lang, a.dueDate) }).replace(/^⏳ /, ""))})` : ""}`).join("\n")}` : "",
    otherCount ? `\n${tr(lang, "otherActions", { n: otherCount })}` : "",
    `\n🔗 <b>Open in dashboard</b>\n${siteUrl}/app/meetings?open=${encodeURIComponent(meeting.id)}`,
  ].filter(Boolean).join("\n");
}

/* ---------- Old messages that update themselves ---------- */

const linkKeyboard = (text, url) => ({ inline_keyboard: [[{ text, url }]] });

/** The group post's button, with how many are going. */
function rsvpCountKeyboard(event, going, lang = "en") {
  if (!event || !ID_RE.test(String(event.id || ""))) return { inline_keyboard: [] };
  return { inline_keyboard: [[{ text: going ? tr(lang, "btn.goingCount", { n: going }) : tr(lang, "btn.going"), callback_data: `g:${event.id}` }]] };
}

function eventCancelledText(event, siteUrl, lang = "en") {
  return tr(lang, "cancelled", { title: esc(clip(event.title || "Event", 80)) }) + (event.date ? ` (${esc(fmtDate(lang, event.date))})` : "")
    + `\n\n🔗 <b>Open in dashboard</b>\n${siteUrl}/app/events?open=${encodeURIComponent(event.id)}`;
}

/** Mini App button (private chats only): opens the dashboard inside Telegram, signed in. */
const dashboardButton = (siteUrl, to = "/app") => ({ text: "📱 Open dashboard", web_app: { url: `${siteUrl}/tg${to && to !== "/app" ? `?to=${encodeURIComponent(to)}` : ""}` } });

/* ---------- Buttons ---------- */

/** Parse the new buttons' callback_data. Untrusted. */
function parseBotCallback(data) {
  const s = String(data || "");
  let m = /^([yn]):([pemn]):(.+)$/.exec(s);
  if (m) return ID_RE.test(m[3]) ? { action: "approve", approve: m[1] === "y", col: CODE_COL[m[2]], id: m[3] } : null;
  m = /^h:(.+)$/.exec(s);
  if (m) return ID_RE.test(m[1]) ? { action: "checkIn", id: m[1] } : null;
  if (s === "q:off") return { action: "briefOff" };
  m = /^k:(.+)$/.exec(s);
  if (m) return ID_RE.test(m[1]) ? { action: "cantCome", id: m[1] } : null;
  m = /^l:([a-z]{2})$/.exec(s);
  if (m) return LANGS.includes(m[1]) ? { action: "language", lang: m[1] } : null;
  m = /^s:([a-z]+)$/.exec(s);
  if (m) return NOTIFY_KEYS.has(m[1]) ? { action: "setting", key: m[1] } : null;
  m = /^([A-E]):(.+)$/.exec(s);
  if (m) return ID_RE.test(m[2]) ? { action: "application", step: m[1], id: m[2] } : null;
  m = /^t:(.+)$/.exec(s);
  if (m) return ID_RE.test(m[1]) ? { action: "thanksPick", id: m[1] } : null;
  return null;
}

module.exports = {
  ID_RE, GUIDE_PATH, parseCommand, HELP_TEXT, BOT_COMMANDS, GROUP_COMMANDS,
  COL_CODE, LIVE_STATUS, DENY_STATUS, approvalButtons, showApprovalButtons, decideApproval, approvalResultText,
  REPLY_MAP_TTL_MS, chatReplyDenial, CHAT_REPLY_REFUSAL, chatReplyMessage,
  ideaSuggestion, handleOf, findThanksTarget, thanksKudos, thanksPickButtons,
  tashkentTime, shouldSendCheckIn, meetingPeople, checkInButton, checkInText, decideCheckIn,
  cantComeButton, decideCantCome, cantComeNote, meetingReminderText, mapButton, settingsText,
  shouldNotifyAssignment, actionAssignedText,
  isGroupChat, groupTarget, groupAnnouncementText, mayPostAnnouncement,
  NOTIFY_KINDS, wants, SETTINGS_TEXT, settingsKeyboard, toggleSetting,
  applicationButtons, applicationConfirm, memberDataFromApplication,
  shouldRemindEvent, eventReminderText, shouldSendMinutes, minutesText,
  linkKeyboard, rsvpCountKeyboard, eventCancelledText, dashboardButton,
  parseBotCallback,
};
