// Suggestions ("ideas"): the author's Telegram note when an admin answers, and
// the thank-you on their profile when it's done. Pure; I/O in telegram.js
// (suggestionAnswered). The app's statuses are in src/utils/ideas.js.

const { t } = require("./i18n");

const STATUSES = ["new", "reviewing", "planned", "done", "not-now"];
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s, n) => { const x = String(s || "").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const statusOf = (s) => (s && STATUSES.includes(s.status) ? s.status : "new");

/** Tell the author? An answer they haven't been told about yet. */
function needsTelling(s) {
  const at = Date.parse((s && s.answeredAt) || "");
  if (!Number.isFinite(at)) return false;
  const told = Date.parse((s && s.authorToldAt) || "");
  return !Number.isFinite(told) || told < at;
}

/** A thank-you is due: done, and not thanked before. */
const thanksDue = (s) => statusOf(s) === "done" && !s.thankedAt;

/** The kudos the author gets: names only what it led to (public), never the idea. */
function ideaKudos(s, fromUid, fromName, now = Date.now()) {
  const led = s.outcome && s.outcome.title ? clip(s.outcome.title, 120) : "";
  return {
    id: `${fromUid}_${s.author}_general_idea-${s.id}`,
    data: {
      from: String(fromUid), fromName: clip(fromName || "The Student Union", 100), to: String(s.author),
      kind: "general", itemId: `idea-${s.id}`, itemTitle: led,
      message: led ? "Thank you for the idea behind this!" : "Thank you for a great idea — we put it to use.",
      createdAt: new Date(now),
    },
  };
}

/** The author's Telegram note, in their language. */
function answerText(s, lang = "en", { thanked = false } = {}) {
  const lines = [t(lang, "idea.head", { title: esc(clip(s.title || s.message, 80)) }), t(lang, `idea.st.${statusOf(s)}`)];
  if (s.reply) lines.push(`\n💬 ${esc(clip(s.reply, 600))}`);
  if (s.outcome && s.outcome.title) lines.push(t(lang, "idea.ledTo", { title: esc(clip(s.outcome.title, 80)) }));
  if (thanked) lines.push(`\n${t(lang, "idea.thanks")}`);
  return lines.join("\n");
}

module.exports = { STATUSES, statusOf, needsTelling, thanksDue, ideaKudos, answerText };
