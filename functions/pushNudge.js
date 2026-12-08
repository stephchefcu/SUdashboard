// Browser reminders to connect Telegram (since 2026-12-08). Pure decisions;
// scheduled.js (pushNudges) does the I/O.
//
// A member who hasn't connected Telegram can tap "Remind me in this browser"
// (src/components/TelegramReminder.jsx). That stores the browser's push token
// in pushSubs/{uid} (theirs only, rules-checked). This is the ONLY thing these
// pushes are for: a nudge to connect Telegram — everything else goes through
// the bot. So:
// - at most MAX_NUDGES, the first FIRST_AFTER_MS after opting in, then one
//   every EVERY_MS;
// - the moment they're on Telegram (or archived, or gone) the subscription is
//   dropped and nothing more is sent;
// - state the server keeps (how many sent, when) is in pushNudges/{uid},
//   server-only, so a client can't reset its own count.

const DAY = 864e5;
const MAX_NUDGES = 3;
const FIRST_AFTER_MS = 2 * DAY;
const EVERY_MS = 7 * DAY;

const ms = (t) => {
  if (!t) return 0;
  if (typeof t.toMillis === "function") return t.toMillis();
  const n = new Date(t).getTime();
  return Number.isFinite(n) ? n : 0;
};

/**
 * What to do about one subscription.
 * @param {{ member: object|null, sub: { tokens?: string[], updatedAt?: any }, state?: { sent?: number, lastSentAt?: any, startedAt?: any }, now?: number }} x
 * @returns {{ action: 'send'|'wait'|'drop', reason: string }}
 */
function nudgeDecision({ member, sub, state = {}, now = Date.now() }) {
  if (!member) return { action: "drop", reason: "no member record" };
  if (String(member.status || "").toLowerCase() === "archived") return { action: "drop", reason: "archived" };
  if (member.telegramChatId) return { action: "drop", reason: "on Telegram" };
  const tokens = Array.isArray(sub?.tokens) ? sub.tokens.filter((x) => typeof x === "string" && x) : [];
  if (!tokens.length) return { action: "drop", reason: "no tokens" };
  const sent = Number(state.sent) || 0;
  if (sent >= MAX_NUDGES) return { action: "drop", reason: "sent them all" };
  const due = sent === 0
    ? (ms(state.startedAt) || ms(sub.updatedAt) || now) + FIRST_AFTER_MS
    : ms(state.lastSentAt) + EVERY_MS;
  return now >= due ? { action: "send", reason: `nudge ${sent + 1} of ${MAX_NUDGES}` } : { action: "wait", reason: "not yet" };
}

/** The one message these pushes carry (data-only; the service worker shows it). */
function nudgeMessage(siteUrl) {
  return {
    title: "Connect Telegram to the SU dashboard",
    body: "Get reminders, event invites and chat messages right in Telegram. It takes a minute: open your profile and tap “Connect Telegram”.",
    link: `${siteUrl}/app/profile`,
  };
}

/** FCM errors that mean the token will never work again. */
const DEAD_TOKEN = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);
const isDeadToken = (code) => DEAD_TOKEN.has(String(code || ""));

module.exports = { nudgeDecision, nudgeMessage, isDeadToken, MAX_NUDGES, FIRST_AFTER_MS, EVERY_MS };
