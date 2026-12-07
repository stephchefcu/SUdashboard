// The morning brief: every day at 08:00 Tashkent, each linked member gets one
// Telegram message with what's on for them TODAY — tasks and action items due
// (or overdue), today's meetings and events — with a ✔️ button per task. Sent
// only when there is something; a member can turn it off (button / /morning
// off → members.morningBrief = false). /today shows the same on demand.
// briefFor() is pure and unit-tested; sendMorningBriefs does the I/O.

const { givenName } = require("./names");
const tgActions = require("./telegramActions");
const { isLiveItem } = require("./scheduling");
const { t, langOf } = require("./i18n");

const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
const isArchived = (m) => ((m && m.status) || "") === "archived";
const MAX_BUTTONS = 5;
const offButton = (lang) => [{ text: t(lang, "btn.stopMorning"), callback_data: "q:off" }];

/**
 * What's on for `member` today. data: { tasks: [{...task, projectId, projectTitle}],
 * actions, meetings, events } — already narrowed to open / live / today.
 * @returns {{ text: string, markup: object } | null} null when there's nothing.
 */
function briefFor(member, data, today, siteUrl, { onDemand = false } = {}) {
  const id = member && member.id;
  if (!id) return null;
  const tasks = (data.tasks || []).filter((t) => t.assignedTo === id)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const actions = (data.actions || []).filter((a) => a.assignee === id)
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const meetings = (data.meetings || []).filter((m) => [m.organizer, ...(Array.isArray(m.attendees) ? m.attendees : [])].includes(id))
    .sort((a, b) => String(a.startTime || "").localeCompare(String(b.startTime || "")));
  const events = (data.events || []).filter((e) => e.organizer === id || (Array.isArray(e.going) && e.going.includes(id)))
    .sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")));
  if (!tasks.length && !actions.length && !meetings.length && !events.length) return null;

  const lang = langOf(member);
  const when = (d) => t(lang, d < today ? "m.overdue" : "m.today");
  const first = esc(clip(givenName(member.name, "there"), 30));
  const lines = [t(lang, "m.hello", { name: first })];
  if (tasks.length || actions.length) {
    lines.push("", t(lang, "m.due"));
    tasks.forEach((k) => lines.push(`• ${esc(clip(k.title, 80))} — ${when(k.dueDate)}${k.projectTitle ? ` · ${esc(clip(k.projectTitle, 40))}` : ""}`));
    actions.forEach((a) => lines.push(`• ${esc(clip(a.text, 80))} — ${when(a.dueDate)}${a.meetingTitle ? ` · ${t(lang, "m.from", { title: esc(clip(a.meetingTitle, 40)) })}` : ""}`));
  }
  if (meetings.length) {
    lines.push("", t(lang, "m.meetings"));
    meetings.forEach((m) => lines.push(`• ${m.startTime ? `${esc(m.startTime)} ` : ""}${esc(clip(m.title, 80))}${m.location ? ` · ${esc(clip(m.location, 40))}` : ""}`));
  }
  if (events.length) {
    lines.push("", t(lang, "m.events"));
    events.forEach((e) => lines.push(`• ${e.time ? `${esc(e.time)} ` : ""}${esc(clip(e.title, 80))}${e.location ? ` · ${esc(clip(e.location, 40))}` : ""}`));
  }
  lines.push("", `🔗 <b>Open in dashboard</b>\n${siteUrl}/app`);

  const rows = [];
  tasks.forEach((k) => {
    const row = tgActions.taskDoneButton(k.projectId, k, lang);
    if (row && rows.length < MAX_BUTTONS) rows.push([{ ...row[0], text: `✔️ ${clip(k.title, 30)}` }]);
  });
  actions.forEach((a) => {
    const row = tgActions.actionDoneButton(a, lang);
    if (row && rows.length < MAX_BUTTONS) rows.push([{ ...row[0], text: `✔️ ${clip(a.text, 30)}` }]);
  });
  if (!onDemand) rows.push(offButton(lang));
  return { text: lines.join("\n"), markup: tgActions.keyboard(rows) };
}

const NOTHING_TODAY = t("en", "m.nothing");
const nothingToday = (member) => t(langOf(member), "m.nothing");

/** Today's open / live data for everyone (a handful of queries, once). */
async function loadToday(db, today) {
  const [projects, actionsSnap, meetingsSnap, eventsSnap] = await Promise.all([
    db.collection("projects").where("status", "in", tgActions.JOINABLE).get(),
    db.collection("actions").where("done", "==", false).get(),
    db.collection("meetings").where("date", "==", today).get(),
    db.collection("events").where("date", "==", today).get(),
  ]);
  const tasks = [];
  await Promise.all(projects.docs.map(async (p) => {
    const due = await p.ref.collection("tasks").where("dueDate", "<=", today).get();
    due.docs.forEach((t) => {
      const task = t.data();
      if (task.dueDate && String(task.status || "").toLowerCase() !== "done") {
        tasks.push({ id: t.id, ...task, projectId: p.id, projectTitle: p.data().title });
      }
    });
  }));
  return {
    tasks,
    actions: actionsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a) => a.dueDate && a.dueDate <= today && !a.taskId),
    meetings: meetingsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(isLiveItem),
    events: eventsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter(isLiveItem),
  };
}

/** Send everyone's brief, once per day (botState marker). Returns messages sent. */
async function sendMorningBriefs({ db, send, siteUrl, now = new Date() }) {
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  try {
    await db.collection("botState").doc(`brief-${today}`).create({ at: now.toISOString() });
  } catch {
    return 0; // already sent today
  }
  const [data, membersSnap] = await Promise.all([loadToday(db, today), db.collection("members").get()]);
  let sent = 0;
  for (const d of membersSnap.docs) {
    const m = { id: d.id, ...d.data() };
    if (!m.telegramChatId || isArchived(m) || !String(m.name || "").trim() || m.morningBrief === false) continue;
    const brief = briefFor(m, data, today, siteUrl);
    if (brief && await send(m.telegramChatId, brief.text, brief.markup, langOf(m))) sent += 1;
  }
  return sent;
}

module.exports = { briefFor, loadToday, sendMorningBriefs, NOTHING_TODAY, nothingToday };
