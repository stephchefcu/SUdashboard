// Department tools — regions (Foreign Affairs first, any department later).
// Pure decisions only; the I/O is in regionsIo.js. Unit-tested in regions.test.js.
//
// A region's community Telegram group is counted, never read: per day the bot
// keeps how many messages there were, how many people joined / left, and a
// salted hash of each poster (so "how many different people posted" can be
// counted for a week). No text, no names, no Telegram ids are stored, and the
// hashes are deleted after DAY_KEEP days.

const crypto = require("crypto");

const DAY_KEEP = 8;                    // days of poster hashes kept (a week + today)
const LINK_TTL_MS = 30 * 60 * 1000;    // a "Connect group" link works for 30 minutes
const WEEKS_KEPT = 26;                 // member counts by week, on the region doc
const CODE_RE = /^rg[0-9a-f]{20}$/;

const lc = (v) => String(v == null ? "" : v).trim().toLowerCase();
const list = (v) => (Array.isArray(v) ? v : []);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const tashkentDay = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);

/** A department's tools: departments.features (admin-set). */
const featuresOf = (dept) => list(dept && dept.features).filter((f) => typeof f === "string");
const hasRegions = (dept) => featuresOf(dept).includes("regions");

/** The ids one member answers to (doc id and Auth uid). */
const idsOf = (m) => [m && m.id, m && m.uid].filter(Boolean).map(String);

/**
 * Head (departments.headId) or a deputy (departments.deputyIds) of this
 * department. A deputy only while still in it, like the rules' isDeptLead.
 */
function isLead(dept, member) {
  if (!dept || !member) return false;
  const ids = idsOf(member);
  if (dept.headId && ids.includes(String(dept.headId))) return true;
  return inDept(dept, member) && list(dept.deputyIds).some((d) => ids.includes(String(d)));
}
const inDept = (dept, member) => !!dept && !!member && !!dept.name && member.department === dept.name;

/**
 * What to undo when `member` leaves department `dept`: their place among the
 * deputies, and the regions where they're the manager or the head of region.
 * Returns { deputyIds (or null when unchanged), regions: [{ id, patch }] }.
 */
function leavingDept(dept, regions, member) {
  const ids = idsOf(member);
  const deps = list(dept && dept.deputyIds);
  const keep = deps.filter((d) => !ids.includes(String(d)));
  const out = [];
  for (const r of list(regions)) {
    const patch = {};
    if (r.managerId && ids.includes(String(r.managerId))) patch.managerId = null;
    if (r.headId && ids.includes(String(r.headId))) patch.headId = null;
    if (Object.keys(patch).length) out.push({ id: r.id, name: r.name, patch });
  }
  return { deputyIds: keep.length === deps.length ? null : keep, regions: out };
}

/**
 * Who may move `target` to department `to` (a name, or "" for none)? Admins
 * anyone anywhere; a department's head only into or out of their own
 * department. Returns a refusal reason, or null.
 */
function moveDenial({ isAdmin, caller, departments, target, to }) {
  if (!target) return "That member doesn't exist.";
  if (lc(target.status) === "archived") return "That member has left.";
  const toName = String(to || "").trim();
  if (toName && !list(departments).some((d) => d && d.name === toName)) return "That department doesn't exist.";
  if (isAdmin) return null;
  const headOf = (name) => {
    const d = list(departments).find((x) => x && x.name === name);
    return !!d && !!d.headId && idsOf(caller).includes(String(d.headId));
  };
  const from = String(target.department || "");
  if (toName && headOf(toName)) return null;     // bring someone into your department
  if (!toName && from && headOf(from)) return null; // take someone out of it
  return "Only an admin or the department's head can change someone's department.";
}

/** A fresh code for a "Connect group" link. */
const newLinkCode = () => `rg${crypto.randomBytes(10).toString("hex")}`;
const isLinkCode = (c) => CODE_RE.test(String(c || ""));

/** Telegram's "add this bot to a group, as an admin" link. */
function startGroupUrl(botUsername, code) {
  if (!botUsername) return null;
  return `https://t.me/${encodeURIComponent(botUsername)}?startgroup=${code}&admin=invite_users`;
}

/**
 * May this pending link be used now? With its code (`/start <code>` in the group)
 * anyone holding the link may, once, within 30 minutes — the lead who made it is
 * told who did, and can disconnect. Without the code (the bot was just added) only
 * the lead's own Telegram matches it (`sameAccount`).
 */
function linkDenial(link, { fromId, now = Date.now(), sameAccount = false } = {}) {
  if (!link) return "unknown";
  if (!link.expiresAt || Date.parse(link.expiresAt) < now) return "expired";
  if (sameAccount && String(link.byChat || "") !== String(fromId || "")) return "wrong-person";
  return null;
}

/** A poster's hash: keyed by a server secret, so it can't be turned back into an id. */
function posterHash(secret, userId) {
  return crypto.createHmac("sha256", String(secret || "region-posters")).update(`poster:${userId}`).digest("hex").slice(0, 16);
}

// Service messages (someone joined, the title changed, a pin …) aren't talk.
const SERVICE_KEYS = [
  "new_chat_members", "left_chat_member", "new_chat_title", "new_chat_photo", "delete_chat_photo",
  "group_chat_created", "supergroup_chat_created", "migrate_to_chat_id", "migrate_from_chat_id",
  "pinned_message", "message_auto_delete_timer_changed", "video_chat_started", "video_chat_ended",
  "video_chat_scheduled", "video_chat_participants_invited", "forum_topic_created", "forum_topic_edited",
  "forum_topic_closed", "forum_topic_reopened", "general_forum_topic_hidden", "general_forum_topic_unhidden",
  "boost_added", "chat_background_set", "users_shared", "chat_shared", "write_access_allowed",
];

/**
 * What one group message adds to the day's counts: { messages, joins, leaves,
 * poster } — poster is the sender's Telegram id (hashed before it's stored),
 * or null. Bots and the channel's automatic forwards don't count.
 */
function countMessage(msg) {
  const none = { messages: 0, joins: 0, leaves: 0, poster: null };
  if (!msg || typeof msg !== "object") return none;
  if (Array.isArray(msg.new_chat_members)) {
    return { ...none, joins: msg.new_chat_members.filter((u) => u && !u.is_bot).length };
  }
  if (msg.left_chat_member) return { ...none, leaves: msg.left_chat_member.is_bot ? 0 : 1 };
  if (SERVICE_KEYS.some((k) => msg[k] !== undefined)) return none;
  const from = msg.from;
  if (!from || from.is_bot || msg.is_automatic_forward || msg.sender_chat) return none;
  return { messages: 1, joins: 0, leaves: 0, poster: String(from.id) };
}

const IN = ["member", "administrator", "creator"];
const isIn = (cm) => !!cm && (IN.includes(cm.status) || (cm.status === "restricted" && cm.is_member === true));

/** A chat_member update (needs the bot to be an admin): a join, a leave, or nothing. */
function memberChange(upd) {
  const user = upd && upd.new_chat_member && upd.new_chat_member.user;
  if (!user || user.is_bot) return { joins: 0, leaves: 0 };
  const was = isIn(upd.old_chat_member);
  const now = isIn(upd.new_chat_member);
  if (!was && now) return { joins: 1, leaves: 0 };
  if (was && !now) return { joins: 0, leaves: 1 };
  return { joins: 0, leaves: 0 };
}

/**
 * The last 7 days (ending `day`, inclusive) from the per-day docs:
 * { messages, posters (different people), activeDays, joins, leaves, headLastPosted }.
 * `headHash` is the head of region's poster hash (or null).
 */
function lastWeek(days, day, headHash) {
  const from = addDays(day, -6);
  const inWeek = list(days).filter((d) => d && d.day >= from && d.day <= day);
  const posters = new Set();
  let messages = 0; let joins = 0; let leaves = 0; let activeDays = 0;
  for (const d of inWeek) {
    const n = Number(d.messages) || 0;
    messages += n; joins += Number(d.joins) || 0; leaves += Number(d.leaves) || 0;
    if (n > 0) activeDays += 1;
    list(d.posters).forEach((h) => posters.add(h));
  }
  let headLastPosted = null;
  if (headHash) {
    for (const d of list(days)) {
      if (d && list(d.posters).includes(headHash) && (!headLastPosted || d.day > headLastPosted)) headLastPosted = d.day;
    }
  }
  return { messages, posters: posters.size, activeDays, joins, leaves, headLastPosted, from, to: day };
}

/** Monday (YYYY-MM-DD) of the week holding `day`. */
/**
 * What the region doc keeps from night to night (phase 2's signals need more
 * than the 8 days of regionDays): the last day anyone posted, and for the
 * current head of region the day they were named (first seen here) and the
 * last day they posted. A new head starts afresh.
 */
function trackPresence(region, days, day, headHash) {
  const r = region || {};
  const latest = (a, b) => (!a ? b || null : !b ? a : (a > b ? a : b));
  let lastPost = r.lastPostDay || null;
  for (const d of list(days)) if (d && Number(d.messages) > 0) lastPost = latest(lastPost, d.day);
  const out = { lastPostDay: lastPost || null, headTracked: !!headHash };
  const hid = r.headId ? String(r.headId) : null;
  if (!hid) return { ...out, headSince: null, headSeen: null };
  const since = r.headSince && r.headSince.headId === hid ? r.headSince : { headId: hid, day };
  let seen = r.headSeen && r.headSeen.headId === hid ? r.headSeen.day : null;
  if (headHash) for (const d of list(days)) if (d && list(d.posters).includes(headHash)) seen = latest(seen, d.day);
  return { ...out, headSince: since, headSeen: seen ? { headId: hid, day: seen } : null };
}
function mondayOf(day) {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}

/** The region's member count by week: this week's entry replaced, the oldest dropped. */
function pushWeekly(weekly, day, members) {
  const week = mondayOf(day);
  const rest = list(weekly).filter((w) => w && w.week !== week);
  return [...rest, { week, members: Number(members) || 0 }]
    .sort((a, b) => a.week.localeCompare(b.week))
    .slice(-WEEKS_KEPT);
}

/**
 * Members by month (phase 4's goals): this month's end replaced; a new month
 * starts from the last month's end (the count when it began).
 */
const MONTHS_KEPT = 13;
function pushMonthly(monthly, day, members) {
  const month = String(day).slice(0, 7);
  const n = Number(members) || 0;
  const all = list(monthly).filter((m) => m && m.month).sort((a, b) => a.month.localeCompare(b.month));
  const last = all[all.length - 1];
  if (last && last.month === month) return [...all.slice(0, -1), { ...last, end: n }];
  if (last && last.month > month) return all;
  return [...all, { month, start: last ? Number(last.end) || 0 : n, end: n }].slice(-MONTHS_KEPT);
}

module.exports = {
  DAY_KEEP, LINK_TTL_MS, WEEKS_KEPT, MONTHS_KEPT, pushMonthly,
  addDays, tashkentDay, trackPresence, featuresOf, hasRegions, idsOf, isLead, inDept, leavingDept, moveDenial,
  newLinkCode, isLinkCode, startGroupUrl, linkDenial, posterHash,
  countMessage, memberChange, lastWeek, mondayOf, pushWeekly,
};
