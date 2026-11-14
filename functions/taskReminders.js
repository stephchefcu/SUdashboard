// "Task due tomorrow" Telegram reminders, called hourly from sendReminders.
// A separate module with its I/O passed in (db, send, now), so it can be run
// against the Firestore emulator at any chosen time of day.

const tgActions = require("./telegramActions");
const { wants } = require("./telegramBot");
const { langOf } = require("./i18n");

const isArchived = (m) => ((m && m.status) || "") === "archived";

/**
 * DM each open task's assignee once, the day before its due date, with a
 * "✔️ Done" button. Runs from 09:00 Tashkent (nobody is pinged at night).
 * Only running projects; tasks are read per project (an equality query on a
 * subcollection needs no extra index). Each reminded task is stamped
 * `dueReminderSentAt` — also when the assignee hasn't linked Telegram, so the
 * job doesn't re-check it every hour (the app clears the stamp when the due
 * date or assignee changes).
 *
 * @param {object} deps
 * @param {FirebaseFirestore.Firestore} deps.db
 * @param {(chatId, text, replyMarkup, lang) => Promise<boolean>} deps.send
 * @param {string} deps.siteUrl
 * @param {Date} [deps.now]
 * @returns {Promise<number>} reminders delivered
 */
async function sendTaskReminders({ db, send, siteUrl, now = new Date() }) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "numeric", hourCycle: "h23" }).format(now));
  if (hour < 9 || hour >= 22) return 0; // never in quiet hours (22:00–08:00)
  const tomorrow = new Date(now.getTime() + 24 * 3600 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });

  let sent = 0;
  const projects = await db.collection("projects").where("status", "in", tgActions.JOINABLE).get();
  for (const pDoc of projects.docs) {
    const project = { id: pDoc.id, ...pDoc.data() };
    const due = await pDoc.ref.collection("tasks").where("dueDate", "==", tomorrow).get();
    for (const tDoc of due.docs) {
      const task = { id: tDoc.id, ...tDoc.data() };
      if (!tgActions.shouldRemindTask(task, tomorrow)) continue;
      const ms = await db.collection("members").doc(String(task.assignedTo)).get();
      const m = ms.exists ? ms.data() : null;
      if (m && !isArchived(m) && m.telegramChatId && wants(m, "reminders")) {
        const lang = langOf(m);
        const ok = await send(m.telegramChatId, tgActions.taskReminderText(task, project, siteUrl, lang),
          tgActions.keyboard([[...(tgActions.taskDoneButton(project.id, task, lang) || []), ...(tgActions.snoozeButton({ projectId: project.id, task }, lang) || [])]]), lang);
        if (ok) sent += 1;
      }
      await tDoc.ref.update({ dueReminderSentAt: now.toISOString() }).catch(() => {});
    }
  }
  return sent;
}

/**
 * Meeting action items due tomorrow → their assignee, once, from 09:00
 * Tashkent, with a "✔️ Done" button. Top-level `actions` collection, so the
 * dueDate equality query uses an automatic index. Stamped like tasks.
 */
async function sendActionReminders({ db, send, siteUrl, now = new Date() }) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tashkent", hour: "numeric", hourCycle: "h23" }).format(now));
  if (hour < 9 || hour >= 22) return 0; // never in quiet hours (22:00–08:00)
  const tomorrow = new Date(now.getTime() + 24 * 3600 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });
  let sent = 0;
  const due = await db.collection("actions").where("dueDate", "==", tomorrow).get();
  for (const aDoc of due.docs) {
    const action = { id: aDoc.id, ...aDoc.data() };
    if (!tgActions.shouldRemindAction(action, tomorrow)) continue;
    const ms = await db.collection("members").doc(String(action.assignee)).get();
    const m = ms.exists ? ms.data() : null;
    if (m && !isArchived(m) && m.telegramChatId && wants(m, "reminders")) {
      const lang = langOf(m);
      const ok = await send(m.telegramChatId, tgActions.actionReminderText(action, siteUrl, lang),
        tgActions.keyboard([[...(tgActions.actionDoneButton(action, lang) || []), ...(tgActions.snoozeButton({ action }, lang) || [])]]), lang);
      if (ok) sent += 1;
    }
    await aDoc.ref.update({ dueReminderSentAt: now.toISOString() }).catch(() => {});
  }
  return sent;
}

module.exports = { sendTaskReminders, sendActionReminders };
