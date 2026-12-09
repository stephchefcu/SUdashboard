// Monthly highlights on Telegram, run from the hourly sendReminders job.
// On the 1st from 10:00 Tashkent, once per month (a botState/highlights-YYYY-MM
// marker is created atomically, so later runs do nothing): every active,
// linked member gets last month's highlights. A month with nothing to report
// sends nothing. I/O (db, send, now) is injected, like birthdayGreetings.js.
// highlights.mjs is shared with the dashboard, so it's ESM: loaded with import().

const { wants } = require("./telegramBot");
const { langOf } = require("./i18n");

const tashkent = (ms) => new Date(ms + 5 * 3600e3);

async function sendMonthlyHighlights({ db, send, now = Date.now(), siteUrl = "" }) {
  const t = tashkent(now);
  if (t.getUTCDate() !== 1 || t.getUTCHours() < 10) return 0;
  const { previousMonth, monthlyHighlights, highlightsText } = await import("./highlights.mjs");
  const month = previousMonth(now);
  try {
    await db.collection("botState").doc(`highlights-${month.key}`).create({ at: new Date(now).toISOString() });
  } catch (err) {
    if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) return 0; // done this month
    throw err;
  }
  const all = async (name) => (await db.collection(name).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
  const [members, projects, events, kudos] = await Promise.all(["members", "projects", "events", "kudos"].map(all));
  const h = monthlyHighlights({ members, projects, events, kudos }, now, month);
  if (h.empty) return 0;
  // Active, named members only (a nameless doc is a stub, not a member).
  const recipients = members.filter((m) => String(m.status || "").toLowerCase() !== "archived"
    && String(m.name || "").trim() && m.telegramChatId && wants(m, "digest"));
  // Each in their own language (members.lang, missing = English).
  const results = await Promise.all(recipients.map((m) => send(m.telegramChatId, highlightsText(h, siteUrl, langOf(m)), undefined, langOf(m))));
  return results.filter(Boolean).length;
}

module.exports = { sendMonthlyHighlights };
