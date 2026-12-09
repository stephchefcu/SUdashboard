// Dashboard notices (notices/{id}): an admin's message at the top of everyone's
// dashboard from `startsAt` until `endsAt` (or until an admin removes it), and,
// when `telegram` is ticked, sent once on Telegram when it starts. Pure; the I/O
// is sendNoticeOnce in telegram.js. The app's twin is src/utils/notices.js
// (isNoticeLive must agree — a unit test compares them).

const TONES = ["important", "info"];

const ms = (v) => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v;
  if (typeof v.toMillis === "function") return v.toMillis();
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
};

/** Showing now: started (no start = since it was made) and not ended. */
function isNoticeLive(n, now = Date.now()) {
  if (!n || !n.title) return false;
  const start = ms(n.startsAt) ?? ms(n.createdAt) ?? 0;
  const end = ms(n.endsAt);
  return start <= now && (end == null || end > now);
}

/** Send on Telegram now? Ticked, live, and not sent before. */
function shouldSendNotice(n, now = Date.now()) {
  return !!n && n.telegram === true && !n.telegramSentAt && isNoticeLive(n, now);
}

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s, n) => { const t = String(s || "").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** The Telegram text: heading, the message, and the dashboard link (turned into a button). */
function noticeText(n, siteUrl, heading = "📌 Notice") {
  const icon = n.tone === "important" ? "❗️" : "📌";
  return [
    `${icon} <b>${esc(clip(n.title, 140))}</b>`,
    n.body ? `\n${esc(clip(n.body, 1500))}` : "",
    `\n<i>${esc(heading)}</i>`,
    `\n🔗 <b>Open in dashboard</b>\n${siteUrl}/app`,
  ].filter(Boolean).join("\n");
}

module.exports = { TONES, isNoticeLive, shouldSendNotice, noticeText };
