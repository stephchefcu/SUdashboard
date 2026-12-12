/**
 * A new member's first week on Telegram: three short tips after they connect
 * the bot (day 1: their department, head and projects to join; day 3: events
 * with I'm going; day 6: the commands). Pure — the hourly job in scheduled.js
 * (sendWelcomeTips) loads the data, keeps the state in tgWelcome/{memberId}
 * (server-only) and sends.
 *
 * Only for NEW members: joined (joinDate) at most 30 days before they connected,
 * so an old member who connects now isn't told "welcome". "🔕 No more tips"
 * (q:tips) stops the rest. A tip that's more than two weeks late isn't sent.
 */
const { t, fmtDate } = require("./i18n");
const { belongsToDept, deptRoster } = require("./groups");
const { JOINABLE, joinButton, rsvpButton, keyboard } = require("./telegramActions");
const { isLiveItem } = require("./scheduling");

const DAY = 864e5;
const tkDay = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const lc = (s) => String(s || "").toLowerCase();
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s, n) => { const v = String(s || "").replace(/\s+/g, " ").trim(); return v.length > n ? `${v.slice(0, n - 1)}…` : v; };

/** Tip n is due this many Tashkent days after the day they connected. */
const STEP_DAYS = [1, 3, 6];
const STEPS = STEP_DAYS.length;
const NEW_MEMBER_DAYS = 30;
const LATE_DAYS = 14;
// Sent between 11:00 and 20:00 Tashkent: not with the 08:00 brief, never at night.
const SEND_FROM_HOUR = 11;
const SEND_UNTIL_HOUR = 20;

/** Did they join recently enough, before connecting, to count as new? */
function isNewMember(member, linkedAtMs) {
  const joined = String((member && member.joinDate) || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joined) || isNaN(linkedAtMs)) return false;
  const gap = daysBetween(joined, tkDay(linkedAtMs));
  return gap >= -1 && gap <= NEW_MEMBER_DAYS;
}

/**
 * The tip to send now (1, 2 or 3), or null. state: tgWelcome doc ({ sent, stopped }).
 */
function welcomeStepDue({ member, state, nowMs = Date.now() }) {
  if (!member || !member.telegramChatId || lc(member.status) === "archived" || !String(member.name || "").trim()) return null;
  const linkedAtMs = Date.parse(member.telegramLinkedAt || "");
  if (!isNewMember(member, linkedAtMs)) return null;
  const st = state || {};
  const sent = Number(st.sent) || 0;
  if (st.stopped || sent >= STEPS) return null;
  const hour = new Date(nowMs + 5 * 3600e3).getUTCHours();
  if (hour < SEND_FROM_HOUR || hour >= SEND_UNTIL_HOUR) return null;
  const since = daysBetween(tkDay(linkedAtMs), tkDay(nowMs));
  if (since < STEP_DAYS[sent] || since > STEP_DAYS[sent] + LATE_DAYS) return null;
  return sent + 1;
}

const noTipsRow = (lang) => [{ text: t(lang, "btn.noTips"), callback_data: "q:tips" }];
const footer = (siteUrl, route) => `\n\n🔗 <b>Open in dashboard</b>\n${siteUrl}${route}`;
const idsOf = (m) => [m.id, m.uid].filter(Boolean).map(String);

/**
 * The tip's text and buttons. data: { members, departments, projects, events }.
 * @returns {{ text: string, markup: object|null }}
 */
function welcomeMessage(step, { member, lang = "en", data = {}, siteUrl, nowMs = Date.now() }) {
  const { members = [], departments = [], projects = [], events = [] } = data;
  const me = new Set(idsOf(member));
  if (step === 1) {
    const lines = [t(lang, "wel.1", { name: esc(clip(member.name, 60)) }), ""];
    const deptName = member.department || "";
    const dept = departments.find((d) => d && d.name === deptName);
    if (!dept) {
      lines.push(t(lang, "wel.noDept"));
      return { text: lines.join("\n") + footer(siteUrl, "/app/projects"), markup: keyboard([noTipsRow(lang)]) };
    }
    const people = members.filter((m) => m && m.department === deptName && lc(m.status) !== "archived" && String(m.name || "").trim());
    lines.push(t(lang, "wel.dept", { dept: esc(deptName), n: people.length }));
    const head = dept.headId ? people.find((m) => idsOf(m).includes(String(dept.headId))) : null;
    if (head && !idsOf(head).some((x) => me.has(x))) lines.push(t(lang, "wel.head", { head: esc(clip(head.name, 60)) }));
    const roster = deptRoster(members, deptName);
    const open = projects
      .filter((p) => p && p.id && JOINABLE.includes(lc(p.status)) && belongsToDept("projects", p, roster)
        && !(Array.isArray(p.assignedMembers) && p.assignedMembers.some((x) => me.has(String(x)))))
      .sort((a, b) => String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999")))
      .slice(0, 3);
    lines.push("", open.length ? t(lang, "wel.projects") : t(lang, "wel.noProjects"));
    open.forEach((p) => lines.push(`• ${esc(clip(p.title, 70))}`));
    return {
      text: lines.join("\n") + footer(siteUrl, `/app/departments/${encodeURIComponent(deptName)}`),
      markup: keyboard([...open.map((p) => joinButton(p, lang)), noTipsRow(lang)]),
    };
  }
  if (step === 2) {
    const today = tkDay(nowMs);
    const until = tkDay(nowMs + 21 * DAY);
    const soon = events
      .filter((e) => e && e.id && isLiveItem(e) && e.date && e.date >= today && e.date <= until
        && !(Array.isArray(e.going) && e.going.some((x) => me.has(String(x)))))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || "").localeCompare(String(b.time || "")))
      .slice(0, 3);
    const lines = [t(lang, "wel.2"), ""];
    if (soon.length) {
      lines.push(t(lang, "wel.events"));
      soon.forEach((e) => lines.push(`• ${fmtDate(lang, e.date, nowMs)}${e.time ? ` ${esc(e.time)}` : ""} · ${esc(clip(e.title, 70))}`));
    } else {
      lines.push(t(lang, "wel.noEvents"));
    }
    return {
      text: lines.join("\n") + footer(siteUrl, "/app/events"),
      markup: keyboard([...soon.map((e) => rsvpButton(e, { withTitle: true, lang })), noTipsRow(lang)]),
    };
  }
  const lines = [t(lang, "wel.3"), "", ...["help.today", "help.idea", "help.thanks", "help.settings", "help.guide"].map((k) => t(lang, k)), "", t(lang, "wel.3end")];
  return { text: lines.join("\n") + footer(siteUrl, "/app"), markup: null };
}

module.exports = { STEP_DAYS, NEW_MEMBER_DAYS, isNewMember, welcomeStepDue, welcomeMessage };
