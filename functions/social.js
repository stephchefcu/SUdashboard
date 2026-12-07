// Kudos and birthday notifications — the pure parts (texts, who gets what).
// I/O lives in index.js (kudosSent callable, sendReminders). Unit-tested in
// social.test.js. birthdayOn mirrors src/utils/birthdays.js.
const { givenName } = require("./names");
const { t, langOf } = require("./i18n");

const escapeHtml = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

// A kudos is reported by its sender right after writing it; older ones aren't
// a fresh send (e.g. a replayed call) and are ignored.
const KUDOS_FRESH_MS = 10 * 60 * 1000;
const KUDOS_ID_RE = /^[A-Za-z0-9_.-]{1,400}$/;

/** "🙏 Aziza thanked you for Autumn Fair" + their message, Telegram HTML. */
function kudosText({ fromName, itemTitle, message }, lang = "en") {
  const who = escapeHtml(clip(fromName || "A teammate", 40));
  const lines = [itemTitle
    ? t(lang, "k.thankedFor", { who, what: escapeHtml(clip(itemTitle, 60)) })
    : t(lang, "k.thanked", { who })];
  const msg = clip(message, 280);
  if (msg) lines.push(`“${escapeHtml(msg)}”`);
  return lines.join("\n");
}

/* ---------------- Birthdays ---------------- */

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

function parseBirthDate(value) {
  const m = /^(?:\d{4}-)?(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!m) return null;
  const month = Number(m[1]);
  const day = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

/** Is it `member`'s birthday on the Tashkent day containing `ms`? (29 Feb → 28 Feb in other years) */
function birthdayOn(member, ms) {
  const b = parseBirthDate(member && member.birthDate);
  if (!b) return false;
  const t = new Date(ms + 5 * 3600e3);
  const y = t.getUTCFullYear();
  const mo = t.getUTCMonth() + 1;
  const d = t.getUTCDate();
  if (b.month === 2 && b.day === 29 && !isLeap(y)) return mo === 2 && d === 28;
  return b.month === mo && b.day === d;
}

const isActive = (m) => m && (m.status || "") !== "archived";

/**
 * Today's birthday greetings. `members`: [{ id, ...doc }]. Returns
 * [{ birthdayId, sends: [{ uid, chatId, text }] }]: a greeting to the person,
 * and a heads-up to their department's other linked, active members.
 */
function birthdayMessages(members, now) {
  const active = (members || []).filter(isActive);
  return active.filter((m) => birthdayOn(m, now)).map((m) => {
    const name = escapeHtml(clip(m.name || "a teammate", 60));
    const first = escapeHtml(clip(givenName(m.name, "there"), 30));
    const sends = [];
    if (m.telegramChatId) {
      sends.push({ uid: m.id, chatId: m.telegramChatId, text: t(langOf(m), "b.self", { name: first }) });
    }
    if (m.department) {
      active
        .filter((o) => o.id !== m.id && o.department === m.department && o.telegramChatId)
        .forEach((o) => sends.push({ uid: o.id, chatId: o.telegramChatId, text: t(langOf(o), "b.other", { name }) }));
    }
    return { birthdayId: m.id, sends };
  });
}

/** Key for "already greeted this member this year" (Tashkent year). */
const birthdayLogId = (uid, now) => `${uid}_${new Date(now + 5 * 3600e3).getUTCFullYear()}`;

module.exports = {
  KUDOS_FRESH_MS, KUDOS_ID_RE, kudosText,
  parseBirthDate, birthdayOn, birthdayMessages, birthdayLogId,
};
