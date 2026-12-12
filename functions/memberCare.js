/**
 * Looking after members, from the hourly sendReminders job:
 *  - sendWelcomeTips: a new member's three tips in their first week on
 *    Telegram (decisions in welcome.js; state in tgWelcome/{memberId},
 *    server-only — the rules' catch-all denies it).
 *  - sendHeadQuietNotes: on the 1st, each department head privately gets who in
 *    their department has gone quiet (decisions in quiet.js), once per
 *    department and month (botState marker).
 */
const i18n = require("./i18n");
const welcome = require("./welcome");
const quiet = require("./quiet");
const { JOINABLE } = require("./telegramActions");
const { SITE_URL, isArchivedMember, tgSendMsg } = require("./shared");

const DAY = 864e5;
const tkDay = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
const docs = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));

async function claimOnce(db, id) {
  try {
    await db.collection("botState").doc(id).create({ at: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}

/** Every task of these project docs (status, assignee, doneAt). */
async function tasksOf(projectDocs) {
  const out = [];
  await Promise.all(projectDocs.map(async (p) => {
    const ts = await p.ref.collection("tasks").get();
    ts.docs.forEach((d) => out.push({ id: d.id, ...d.data(), projectId: p.id }));
  }));
  return out;
}

/* ---------- Welcome tips ---------- */

async function sendWelcomeTips(db, now = Date.now()) {
  // Anyone who connected in the window a tip can still be due in.
  const since = new Date(now - (welcome.STEP_DAYS[welcome.STEP_DAYS.length - 1] + 15) * DAY).toISOString();
  const linked = docs(await db.collection("members").where("telegramLinkedAt", ">=", since).get());
  if (!linked.length) return 0;
  const states = await Promise.all(linked.map((m) => db.collection("tgWelcome").doc(m.id).get()));
  const due = linked
    .map((m, i) => ({ member: m, ref: states[i].ref, step: welcome.welcomeStepDue({ member: m, state: states[i].exists ? states[i].data() : null, nowMs: now }) }))
    .filter((x) => x.step);
  if (!due.length) return 0;

  const today = tkDay(now);
  const [members, departments, projects, events] = await Promise.all([
    db.collection("members").get().then(docs),
    db.collection("departments").get().then(docs),
    db.collection("projects").where("status", "in", JOINABLE).get().then(docs),
    db.collection("events").where("date", ">=", today).get().then(docs),
  ]);
  const data = { members, departments, projects, events };
  let sent = 0;
  for (const x of due) {
    // Claim the step first, in a transaction: two overlapping runs send it once.
    // eslint-disable-next-line no-await-in-loop
    const mine = await db.runTransaction(async (tx) => {
      const s = await tx.get(x.ref);
      const st = s.exists ? s.data() : {};
      if (st.stopped || (Number(st.sent) || 0) !== x.step - 1) return false;
      tx.set(x.ref, { sent: x.step, [`step${x.step}At`]: new Date(now).toISOString() }, { merge: true });
      return true;
    }).catch(() => false);
    if (!mine) continue;
    const lang = i18n.langOf(x.member);
    const { text, markup } = welcome.welcomeMessage(x.step, { member: x.member, lang, data, siteUrl: SITE_URL, nowMs: now });
    // eslint-disable-next-line no-await-in-loop
    if (await tgSendMsg(x.member.telegramChatId, text, markup, lang) !== null) sent += 1;
  }
  return sent;
}

/** "🔕 No more tips" (q:tips). */
async function stopWelcomeTips(db, memberId) {
  await db.collection("tgWelcome").doc(String(memberId)).set({ stopped: true, stoppedAt: new Date().toISOString() }, { merge: true });
}

/* ---------- The heads' monthly "who's been quiet" ---------- */

async function sendHeadQuietNotes(db, now = Date.now()) {
  if (!quiet.headNoteDue(now)) return 0;
  const month = tkDay(now).slice(0, 7);
  const departments = docs(await db.collection("departments").get()).filter((d) => d.headId && d.name);
  if (!departments.length) return 0;
  const members = docs(await db.collection("members").get());
  const headOf = (d) => members.find((m) => [m.id, m.uid].filter(Boolean).map(String).includes(String(d.headId)));
  const todo = departments.filter((d) => { const h = headOf(d); return h && h.telegramChatId && !isArchivedMember(h); });
  if (!todo.length) return 0;

  const from = tkDay(now - quiet.LOOKBACK_DAYS * DAY);
  const [meetings, events, open, finished] = await Promise.all([
    db.collection("meetings").where("date", ">=", from).get().then(docs),
    db.collection("events").where("date", ">=", from).get().then(docs),
    db.collection("projects").where("status", "in", JOINABLE).get(),
    db.collection("projects").where("completedAt", ">=", new Date(now - quiet.LOOKBACK_DAYS * DAY).toISOString()).get(),
  ]);
  const byId = new Map([...open.docs, ...finished.docs].map((d) => [d.id, d]));
  const tasks = await tasksOf([...byId.values()]);

  let sent = 0;
  for (const d of todo) {
    const head = headOf(d);
    const list = quiet.quietPeople({ department: d.name, headId: d.headId, members, meetings, events, tasks, nowMs: now });
    const lang = i18n.langOf(head);
    const text = quiet.quietNoteText({ department: d.name, quiet: list, lang, siteUrl: SITE_URL, nowMs: now });
    // eslint-disable-next-line no-await-in-loop
    if (!text || !await claimOnce(db, `headquiet-${d.id}-${month}`)) continue;
    // eslint-disable-next-line no-await-in-loop
    if (await tgSendMsg(head.telegramChatId, text, null, lang) !== null) sent += 1;
  }
  return sent;
}

module.exports = { sendWelcomeTips, stopWelcomeTips, sendHeadQuietNotes };
