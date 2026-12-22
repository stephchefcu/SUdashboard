// "Your department" — the bot's weekly loop for regions (phase 3) and the
// month's best head of region (phase 4). Pure: when each message is due and
// what it says, in the reader's language. The I/O is regionLoopIo.js; the
// colours, report statuses and scores come from regionHealth.mjs (shared with
// the app). Unit-tested in regionLoop.test.js.
//
// Who gets what (all private messages, never a group):
//  - heads of region: the report reminder (the department's day and hour,
//    Thursday 12:00 by default) while this week's report isn't sent, and
//    "approved" / "changes asked" when their report is reviewed;
//  - a region's manager (or the leads, when it has none): "the report is in",
//    Monday's summary of their regions, and an alert when a region turns red;
//  - the head and deputies: Monday's overview, and on the 1st the month's best
//    head of region — who is also congratulated.

const { t, fmtDate, fmtMonth } = require("./i18n");

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const footer = (siteUrl, path) => `\n\n🔗 <b>Open in dashboard</b>\n${siteUrl}${path}`;

/** Tashkent's day, hour, weekday (1 = Monday … 7 = Sunday) and date of the month. */
function local(nowMs) {
  const d = new Date(nowMs + 5 * 3600e3);
  return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours(), dow: ((d.getUTCDay() + 6) % 7) + 1, date: d.getUTCDate() };
}

/** Messages go out in the daytime only (9:00–21:00), the hourly job sends each once. */
const daytime = (l) => l.hour >= 9 && l.hour < 21;
const dailyDue = (nowMs) => daytime(local(nowMs));
const reminderDue = (rules, nowMs) => {
  const l = local(nowMs);
  return !!rules && rules.on && l.dow === rules.remindDay && l.hour >= rules.remindHour && l.hour < 21;
};
const summaryDue = (rules, nowMs) => { const l = local(nowMs); return !!rules && rules.on && l.dow === 1 && daytime(l); };
const bestDue = (nowMs) => { const l = local(nowMs); return l.date === 1 && l.hour >= 10 && l.hour < 21; };
/** Alert once when a region turns red (again): not while it stays red. */
const alertDue = (prev, key) => key === "R" && prev !== "R";

const regionPath = (regionId, week) => `/app/your-department/${encodeURIComponent(regionId)}${week ? `?report=${week}` : ""}`;
const REPORTS_PATH = "/app/your-department?tab=reports";
const GROWTH_PATH = "/app/your-department?tab=growth";
/** The day a week's report is due, as a date (week = Monday, dueDay 1–7). */
const dueDate = (week, dueDay) => new Date(Date.parse(`${week}T00:00:00Z`) + (dueDay - 1) * 864e5).toISOString().slice(0, 10);

/** `late` = the week's due day has passed (one region's Remind button can ask for last week's). */
function reminderText({ lang = "en", region, regionId, week, dueDay, changes = false, late = false, siteUrl, nowMs = Date.now() }) {
  const due = fmtDate(lang, dueDate(week, dueDay), nowMs);
  const key = changes ? (late ? "rg.remindChangesLate" : "rg.remindChanges") : late ? "rg.remindLate" : "rg.remind";
  return t(lang, key, { region: esc(region), due, week: fmtDate(lang, week, nowMs) }) + footer(siteUrl, regionPath(regionId, week));
}

function sentText({ lang = "en", region, regionId, week, name, siteUrl, nowMs = Date.now() }) {
  return t(lang, "rg.sent", { region: esc(region), name: esc(name), week: fmtDate(lang, week, nowMs) }) + footer(siteUrl, regionPath(regionId, week));
}

function reviewedText({ lang = "en", status, region, regionId, week, name, note, siteUrl, nowMs = Date.now() }) {
  const vars = { region: esc(region), name: esc(name), week: fmtDate(lang, week, nowMs), note: esc(String(note || "").slice(0, 500)) };
  return t(lang, status === "approved" ? "rg.approved" : "rg.changes", vars) + footer(siteUrl, regionPath(regionId, week));
}

const STATUS_WORD = { approved: "rg.st.approved", sent: "rg.st.sent", changes: "rg.st.changes", missing: "rg.st.missing", draft: "rg.st.missing", noHead: "rg.st.noHead" };

/** Monday's note to a regional manager: each of their regions' report (and colour, when they see colours). */
function summaryText({ lang = "en", week, rows, siteUrl, nowMs = Date.now() }) {
  if (!rows || !rows.length) return null;
  const lines = [t(lang, "rg.sumHead", { week: fmtDate(lang, week, nowMs) }), ""];
  for (const r of rows) {
    const status = [t(lang, STATUS_WORD[r.status] || "rg.st.missing"), r.colour ? t(lang, `rg.c.${r.colour}`) : null].filter(Boolean).join(" · ");
    lines.push(t(lang, "rg.sumLine", { region: esc(r.region), status }));
  }
  return lines.join("\n") + footer(siteUrl, REPORTS_PATH);
}

/** Monday's note to the head and deputies: how many reports came in, who's missing, who's red. */
function overviewText({ lang = "en", dept, week, sent, n, missing = [], reds = [], siteUrl, nowMs = Date.now() }) {
  if (!n) return null;
  const lines = [t(lang, "rg.overview", { dept: esc(dept), week: fmtDate(lang, week, nowMs), sent, n })];
  if (missing.length) lines.push(t(lang, "rg.noReport", { list: missing.map(esc).join(", ") }));
  if (reds.length) lines.push(t(lang, "rg.reds", { list: reds.map(esc).join(", ") }));
  return lines.join("\n") + footer(siteUrl, REPORTS_PATH);
}

function alertText({ lang = "en", region, regionId, siteUrl }) {
  return t(lang, "rg.alert", { region: esc(region) }) + footer(siteUrl, regionPath(regionId));
}

const PLACES = ["🥇", "🥈", "🥉"];
/** The 1st: last month's three best heads of region, to the head and deputies. */
function bestText({ lang = "en", dept, month, top, siteUrl }) {
  if (!top || !top.length) return null;
  const lines = [t(lang, "rg.best", { dept: esc(dept), month: fmtMonth(lang, month) }), ""];
  top.slice(0, 3).forEach((x, i) => lines.push(t(lang, "rg.bestLine", { place: PLACES[i], name: esc(x.name), region: esc(x.region), score: x.score })));
  lines.push("", `<i>${t(lang, "rg.bestFoot")}</i>`);
  return lines.join("\n") + footer(siteUrl, GROWTH_PATH);
}

function bestYouText({ lang = "en", name, dept, month, region, score, siteUrl }) {
  return t(lang, "rg.bestYou", { name: esc(name), dept: esc(dept), month: fmtMonth(lang, month), region: esc(region), score }) + footer(siteUrl, GROWTH_PATH);
}

module.exports = {
  local, dailyDue, reminderDue, summaryDue, bestDue, alertDue, dueDate, regionPath,
  reminderText, sentText, reviewedText, summaryText, overviewText, alertText, bestText, bestYouText,
};
