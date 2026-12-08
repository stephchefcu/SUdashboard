// Chat inside projects / events — the server side of a new message: who gets a
// Telegram notification, how often, and what it says. Pure (no Firebase), so
// it's unit-tested in chat.test.js; the I/O lives in chatMessageSent in index.js.

const { t } = require("./i18n");

const CHAT_KINDS = new Set(["projects", "events"]);
const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;

// At most one notification per chat per person in this window — a busy chat
// shouldn't buzz someone's phone for every line. An @mention always gets through.
const NOTIFY_GAP_MS = 10 * 60 * 1000;
// Someone who had the chat open this recently is reading it already.
const SEEN_RECENTLY_MS = 2 * 60 * 1000;
// The client reports its own message right after sending; anything older isn't
// a fresh send (e.g. a replayed call) and is ignored.
const FRESH_MS = 10 * 60 * 1000;

const escapeHtml = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

/**
 * Everyone in the chat by member id — mirrors canUseChat() in firestore.rules:
 * the item's parties (uid, or email for createdBy / proposedTo /
 * assignedMembers), and for an event everyone going. `emailToId` resolves
 * email references. Admins aren't added: they can read any chat but are only
 * notified for chats they're part of.
 */
function chatMemberIds(kind, item, emailToId = new Map()) {
  if (!item) return [];
  const ids = new Set();
  const add = (v) => {
    if (!v || typeof v !== "string") return;
    if (v.includes("@")) { const id = emailToId.get(v.toLowerCase()); if (id) ids.add(id); } else ids.add(v);
  };
  [item.createdBy, item.proposedTo].forEach(add);
  [item.organizer, item.proposedBy].forEach((v) => { if (v && typeof v === "string" && !v.includes("@")) ids.add(v); });
  (Array.isArray(item.assignedMembers) ? item.assignedMembers : []).forEach(add);
  if (kind === "events") (Array.isArray(item.going) ? item.going : []).forEach((v) => { if (typeof v === "string") ids.add(v); });
  return [...ids];
}

/** Email references in the item that need resolving to member ids. */
function emailRefs(item) {
  if (!item) return [];
  const refs = [item.createdBy, item.proposedTo, ...(Array.isArray(item.assignedMembers) ? item.assignedMembers : [])];
  return [...new Set(refs.filter((v) => typeof v === "string" && v.includes("@")).map((v) => v.toLowerCase()))];
}

/**
 * Should `uid` get a Telegram ping for this message?
 * Not if they wrote it, have no linked Telegram, aren't an active member, or
 * are looking at the chat right now; mentions bypass the per-chat throttle.
 */
function shouldNotify({ uid, authorId, member, mentioned, lastNotifiedAt, seenAt, now }) {
  if (!uid || uid === authorId) return false;
  if (!member || !member.telegramChatId || (member.status || "") === "archived") return false;
  if (seenAt && now - seenAt < SEEN_RECENTLY_MS) return false;
  if (mentioned) return true;
  return !(lastNotifiedAt && now - lastNotifiedAt < NOTIFY_GAP_MS);
}

/**
 * Worth reading this member's records at all? Only answers false where
 * shouldNotify() would too (the author, or pinged within NOTIFY_GAP_MS and not
 * @mentioned) — so a busy chat doesn't re-read everyone for every message.
 */
function worthReading({ uid, authorId, mentioned, lastNotifiedAt, now }) {
  if (!uid || uid === authorId) return false;
  return !!mentioned || !(lastNotifiedAt && now - lastNotifiedAt < NOTIFY_GAP_MS);
}

/** Where "Open chat" leads. */
const chatRoute = (kind, id) => (kind === "projects" ? `/app/projects/${id}?tab=chat` : `/app/events?chat=${id}`);

/** The notification text (Telegram HTML; everything user-written is escaped). */
function chatNotifyText({ kind, itemTitle, authorName, text, hasPhoto, mentioned, pollQuestion, lang = "en" }) {
  const where = escapeHtml(clip(itemTitle || (kind === "projects" ? "a project" : "an event"), 60));
  const who = escapeHtml(clip(authorName || "Someone", 40));
  const head = t(lang, mentioned ? "c.mention" : "c.msg", { who, where });
  const body = clip(text, 300);
  const lines = [head];
  if (body) lines.push(escapeHtml(body));
  if (hasPhoto) lines.push(t(lang, "c.photo"));
  if (pollQuestion) lines.push(t(lang, "c.poll", { q: escapeHtml(clip(pollQuestion, 200)) }));
  return lines.join("\n");
}

/** Validate the client's report of a sent message. Returns an error string or null. */
function badChatRef({ kind, id, msgId }) {
  if (!CHAT_KINDS.has(kind)) return "unknown chat kind";
  if (!ID_RE.test(String(id || "")) || !ID_RE.test(String(msgId || ""))) return "bad id";
  return null;
}

module.exports = {
  CHAT_KINDS, NOTIFY_GAP_MS, SEEN_RECENTLY_MS, FRESH_MS, worthReading,
  chatMemberIds, emailRefs, shouldNotify, chatRoute, chatNotifyText, badChatRef,
};
