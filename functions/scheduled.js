/**
 * Scheduled jobs: finishing done projects and past events, the weekly digest,
 * hourly reminders, meeting check-ins and the morning brief.
 * Split out of index.js, which only re-exports the functions.
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { isLiveItem, isPastLiveEvent, missingStatusFill, progressToHeal } = require("./scheduling");
const tgActions = require("./telegramActions");
const bot = require("./telegramBot");
const i18n = require("./i18n");
const notices = require("./notices");
const delivery = require("./delivery");
const { sendTaskReminders, sendActionReminders } = require("./taskReminders");
const { sendBirthdayGreetings } = require("./birthdayGreetings");
const { sendMonthlyHighlights } = require("./monthlyHighlights");
const morning = require("./morningBrief");
const { SITE_URL, TELEGRAM_BOT_TOKEN, escapeHtml, findOwnMemberDoc, isArchivedMember, isStubMember, tashkentToday, tgDashboardFooter, tgSend } = require("./shared");
const pushNudge = require("./pushNudge");
const { deliver, flushHeld, sendMinutesOnce, sendDueNotices } = require("./telegram");
const deptGroups = require("./deptGroups");
const memberCare = require("./memberCare");
const regionLoopIo = require("./regionLoopIo");

/**
 * Auto-archive projects that have been "done" for at least 30 minutes.
 * Runs server-side on a schedule (every 15 min) instead of a client-side
 * setInterval, so it happens consistently regardless of how many browsers are
 * open. Members can restore an archived project from the Projects "Archive" tab.
 */
exports.archiveCompletedProjects = onSchedule("every 15 minutes", async () => {
  const db = admin.firestore();
  const cutoff = Date.now() - 1800000; // 30 minutes ago
  const snap = await db.collection("projects").where("status", "==", "done").get();

  const batch = db.batch();
  let count = 0;
  snap.forEach((docSnap) => {
    const p = docSnap.data();
    const completed = p.completedAt ? new Date(p.completedAt).getTime() : NaN;
    if (!isNaN(completed) && completed <= cutoff) {
      batch.update(docSnap.ref, { status: "archived" });
      count += 1;
    }
  });

  if (count > 0) {
    await batch.commit();
  }
  console.log(`archiveCompletedProjects: archived ${count} project(s).`);
});

/**
 * Finish (archive) events once their day is over, so nobody has to press
 * "Mark finished" on every event. Runs just after midnight Tashkent, so
 * yesterday's events move to the Events archive (where they can be restored).
 * Only dated, live events — see isPastLiveEvent.
 *
 * First it gives legacy projects / events with no status the one everything
 * already reads them as (missingStatusFill): the app's recent-items queries
 * filter on status and would otherwise never see them.
 */
exports.finishPastEvents = onSchedule({ schedule: "15 0 * * *", timeZone: "Asia/Tashkent" }, async () => {
  const db = admin.firestore();
  await fillMissingStatus(db);
  await healProgress(db);
  const today = tashkentToday();
  // Single-field range query (automatic index); status is checked in code so
  // legacy events with no status are included.
  const snap = await db.collection("events").where("date", "<", today).get();
  const due = snap.docs.filter((d) => isPastLiveEvent(d.data(), today));
  for (let i = 0; i < due.length; i += 400) {
    const batch = db.batch();
    due.slice(i, i + 400).forEach((d) => batch.update(d.ref, { status: "archived" }));
    await batch.commit();
  }
  console.log(`finishPastEvents: finished ${due.length} event(s).`);
});

/** See progressToHeal (functions/scheduling.js): open projects' tasks, once a night. */
async function healProgress(db) {
  const snap = await db.collection("projects").where("status", "in", ["todo", "in-progress"]).get();
  let healed = 0;
  for (const d of snap.docs) {
    if (d.data().progressManual) continue;
    const tasks = await d.ref.collection("tasks").get();
    const progress = progressToHeal(d.data(), tasks.docs.map((t) => t.data()), tgActions.progressFromTasks);
    if (progress === null) continue;
    await d.ref.update({ progress });
    healed += 1;
  }
  if (healed) console.log(`finishPastEvents: brought ${healed} project(s)' progress in line with their tasks.`);
}

/** See missingStatusFill (functions/scheduling.js). Reads projects + events once a night. */
async function fillMissingStatus(db) {
  let filled = 0;
  for (const col of ["projects", "events"]) {
    const snap = await db.collection(col).get();
    const todo = snap.docs.map((d) => [d.ref, missingStatusFill(col, d.data())]).filter(([, s]) => s);
    for (let i = 0; i < todo.length; i += 400) {
      const batch = db.batch();
      todo.slice(i, i + 400).forEach(([ref, status]) => batch.update(ref, { status }));
      await batch.commit();
    }
    filled += todo.length;
  }
  if (filled) console.log(`finishPastEvents: gave ${filled} legacy item(s) a status.`);
}

/* ============================================================================
   SCHEDULED DIGESTS & REMINDERS
   ========================================================================== */

// Times are stored as Tashkent-local date (YYYY-MM-DD) + time (HH:mm).
function tashkentTime(dateStr, timeStr) {
  if (!dateStr) return NaN;
  return new Date(`${dateStr}T${timeStr || "00:00"}:00+05:00`).getTime();
}

/**
 * Weekly digest — Mondays 08:00 Tashkent. Telegram-DMs each linked member a
 * summary of their week ahead (their meetings, their project deadlines, and
 * upcoming events). Members who haven't linked Telegram, or who have nothing of
 * their own scheduled, are skipped so we never send an empty message. Delivery
 * failures never throw. (Email is reserved for approvals; everything else — this
 * digest included — goes through the Telegram bot.)
 */
exports.weeklyDigest = onSchedule(
  { schedule: "0 8 * * 1", timeZone: "Asia/Tashkent", secrets: [TELEGRAM_BOT_TOKEN] },
  async () => {
    const db = admin.firestore();
    const now = Date.now();
    const weekAhead = now + 7 * 24 * 3600 * 1000;
    const inWeek = (dateStr, timeStr) => {
      const t = tashkentTime(dateStr, timeStr);
      return !isNaN(t) && t >= now && t <= weekAhead;
    };

    const [membersSnap, meetingsSnap, eventsSnap, projectsSnap] = await Promise.all([
      db.collection("members").get(),
      db.collection("meetings").get(),
      db.collection("events").get(),
      db.collection("projects").get(),
    ]);
    const members = membersSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    // Only items that are actually on: a proposed, denied or cancelled meeting
    // or event is not "your week ahead" (see isLiveItem).
    const meetings = meetingsSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((m) => isLiveItem(m) && inWeek(m.date, m.startTime));
    const events = eventsSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .filter((e) => isLiveItem(e) && inWeek(e.date, e.time));
    const projects = projectsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Telegram bullet list. Dynamic content is HTML-escaped because tgSend sends
    // with parse_mode "HTML"; only our own <b> tags survive sanitisation.
    const tgList = (items, render) => items.map((it) => `• ${render(it)}`).join("\n");

    // Active projects nobody has picked up — the concrete "here's a way in" hook
    // for a member with nothing of their own this week.
    const unownedProjects = projects.filter((p) =>
      ["todo", "in-progress"].includes((p.status || "").toLowerCase()) &&
      !(Array.isArray(p.assignedMembers) && p.assignedMembers.length > 0));

    let sent = 0;
    await Promise.allSettled(members.map(async (m) => {
      if (!m.telegramChatId || isArchivedMember(m) || isStubMember(m) || !bot.wants(m, "digest")) return;
      const ids = [m.id, m.uid].filter(Boolean);
      const myMeetings = meetings.filter((mt) => ids.includes(mt.organizer) ||
        (Array.isArray(mt.attendees) && mt.attendees.some((a) => ids.includes(a))));
      const myDeadlines = projects.filter((p) => inWeek(p.dueDate) &&
        isLiveItem(p) && (p.status || "").toLowerCase() !== "done" &&
        Array.isArray(p.assignedMembers) && p.assignedMembers.some((a) => ids.includes(a)));

      const hasPersonal = myMeetings.length > 0 || myDeadlines.length > 0;

      // This used to `return` unless the member had a meeting or a deadline,
      // which inverted the whole point of a digest: members with nothing
      // assigned — exactly the ones drifting away — were the only ones
      // guaranteed to hear nothing, so disengagement fed itself. Everyone now
      // gets the community view and a way back in. We still stay silent when
      // there is genuinely nothing to report, because a hollow "nothing is
      // happening" message is worse than quiet.
      if (!hasPersonal && events.length === 0 && unownedProjects.length === 0) return;

      // In the member's language (members.lang); dates as "Mon 16 Nov".
      const lang = i18n.langOf(m);
      const L = (key, vars) => i18n.t(lang, key, vars);
      const when = (date, time) => escapeHtml(i18n.fmtWhen(lang, date, time));
      const due = (date) => escapeHtml(L("dg.due", { date: i18n.fmtDate(lang, date) }));
      const sections = [
        L("dg.hi", { name: escapeHtml(m.name) || "there" }),
        L(hasPersonal ? "dg.yourWeek" : "dg.thisWeek"),
      ];
      if (myMeetings.length) {
        sections.push(`${L("dg.meetings")}\n` + tgList(myMeetings, (mt) => `${escapeHtml(mt.title)} — ${when(mt.date, mt.startTime)}`));
      }
      if (myDeadlines.length) {
        sections.push(`${L("dg.deadlines")}\n` + tgList(myDeadlines, (p) => `${escapeHtml(p.title)} — ${due(p.dueDate)}`));
      }
      if (events.length) {
        sections.push(`${L("dg.events")}\n` + tgList(events.slice(0, 6), (e) => `${escapeHtml(e.title)} — ${when(e.date)}${e.location ? " · " + escapeHtml(e.location) : ""}`));
      }
      // Only pitch open work to members who have none of their own — someone
      // already loaded up doesn't need recruiting.
      if (!hasPersonal && unownedProjects.length) {
        sections.push(`${L("dg.open")}\n`
          + tgList(unownedProjects.slice(0, 5), (p) => `${escapeHtml(p.title)}${p.dueDate ? ` — ${due(p.dueDate)}` : ""}`)
          + `\n\n${L("dg.wantIn")}`);
      }
      // Footer already begins with its own blank line, so append rather than
      // push (push would double the spacing via the "\n\n" join below).
      // One-tap actions: "Going" for up to 3 upcoming events this member hasn't
      // said yes to yet, and "Join" for open projects when they have nothing of
      // their own (see telegramActions.js; presses are re-checked server-side).
      const today = tashkentToday();
      const rows = events
        .filter((e) => tgActions.isRsvpOpen(e, today) && !(Array.isArray(e.going) && e.going.some((g) => ids.includes(g))))
        .slice(0, 3)
        .map((e) => tgActions.rsvpButton(e, { withTitle: true, lang }));
      if (!hasPersonal) unownedProjects.slice(0, 3).forEach((p) => rows.push(tgActions.joinButton(p, lang)));
      const ok = await tgSend(m.telegramChatId, sections.join("\n\n") + tgDashboardFooter("/app"), tgActions.keyboard(rows), lang);
      if (ok) sent += 1;
    }));
    // Each department group that wants it: "This week in …".
    const groupsSent = await deptGroups.sendGroupSummaries(db, "digest").catch((err) => { console.warn("group digests:", err); return 0; });
    console.log(`weeklyDigest: messaged ${sent} member(s) and ${groupsSent} department group(s) on Telegram.`);
  },
);

/**
 * Reminders — runs hourly. DMs each linked attendee (and the organizer) a
 * Telegram reminder ~24h before a meeting, exactly once (deduped by stamping
 * `reminder24hSentAt` on the meeting doc), and each task's assignee the day
 * before it's due, with a "✔️ Done" button (taskReminders.js). Unlinked
 * members are skipped.
 */
exports.sendReminders = onSchedule(
  { schedule: "every 60 minutes", secrets: [TELEGRAM_BOT_TOKEN] },
  async () => {
    const db = admin.firestore();
    const now = Date.now();
    const in24h = now + 24 * 3600 * 1000;
    const snap = await db.collection("meetings").get();

    let sent = 0;
    // 08:00 — or the first run after it: last night's held messages.
    sent += await flushHeld(db, now).catch((err) => { console.warn("flushHeld failed:", err); return 0; });
    const quiet = delivery.isQuiet(now);
    for (const docSnap of snap.docs) {
      const m = docSnap.data() || {};
      if (m.reminder24hSentAt || quiet) continue; // quiet hours: the 08:00 run sends it (not stamped)
      // Skip anything not actually on — completed, cancelled (what "Deny"
      // sets), or still a proposal. Not stamped, so a proposal approved later
      // still gets its reminder on a subsequent run.
      if (!isLiveItem(m)) continue;
      const t = tashkentTime(m.date, m.startTime);
      if (isNaN(t) || t < now || t > in24h) continue;

      const recipientIds = new Set([...(Array.isArray(m.attendees) ? m.attendees : []), m.organizer].filter(Boolean));
      const meeting = { ...m, id: docSnap.id };

      await Promise.all([...recipientIds].map(async (id) => {
        const ms = await db.collection("members").doc(String(id)).get();
        if (!ms.exists || isArchivedMember(ms.data()) || !bot.wants(ms.data(), "reminders")) return;
        const chatId = ms.data().telegramChatId;
        const lang = i18n.langOf(ms.data());
        const isOrganiser = String(m.organizer) === String(id);
        // The organiser doesn't get "Can't come" — they run it.
        const text = isOrganiser ? bot.meetingReminderText(meeting, SITE_URL, lang).replace(`\n\n${i18n.t(lang, "cantComeHint")}`, "") : bot.meetingReminderText(meeting, SITE_URL, lang);
        if (chatId) {
          const ok = await tgSend(chatId, notices.addWhy(text, lang, isOrganiser ? "why.organiser" : "why.invited"),
            tgActions.keyboard([isOrganiser ? null : bot.cantComeButton(meeting, lang)]), lang);
          if (ok) sent += 1;
        }
      }));

      // Stamp so the next hourly run doesn't re-send.
      await docSnap.ref.set({ reminder24hSentAt: new Date().toISOString() }, { merge: true }).catch(() => {});
    }
    // Minutes of meetings that ended 2 h – 3 days ago and weren't marked completed.
    for (const docSnap of quiet ? [] : snap.docs) {
      if (!bot.shouldSendMinutes({ id: docSnap.id, ...docSnap.data() }, now)) continue;
      sent += await sendMinutesOnce(db, docSnap.id).catch((err) => { console.warn("minutes failed:", err); return 0; });
    }
    // "Remind me tomorrow" presses whose day has come.
    if (!quiet) sent += await sendSnoozed(db, now).catch((err) => { console.warn("snoozes failed:", err); return 0; });
    // Bundling memory older than a day isn't needed any more.
    await db.collection("tgRecent").where("at", "<", now - 864e5).limit(300).get()
      .then((old) => Promise.all(old.docs.map((d) => d.ref.delete()))).catch(() => {});
    // Tasks due tomorrow → the assignee, once, with a "✔️ Done" button.
    sent += await sendTaskReminders({ db, send: tgSend, siteUrl: SITE_URL });
    // Meeting action items due tomorrow, with a Done button.
    sent += await sendActionReminders({ db, send: tgSend, siteUrl: SITE_URL }).catch((err) => {
      console.warn("action reminders failed:", err);
      return 0;
    });
    // Birthdays: once a day from 09:00 Tashkent — the person and their department.
    sent += await sendBirthdayGreetings({ db, send: tgSend }).catch((err) => {
      console.warn("birthday greetings failed:", err);
      return 0;
    });
    sent += await deptGroups.postBirthdays(db).catch((err) => {
      console.warn("group birthdays failed:", err);
      return 0;
    });
    // Department groups: Thursday's deadlines (from 12:00) and Friday's wins (from 17:00), once each.
    sent += await deptGroups.sendWeeklyGroupPosts(db).catch((err) => {
      console.warn("group weekly posts failed:", err);
      return 0;
    });
    // New members' three welcome tips (11:00–20:00), and on the 1st each head's "who's been quiet".
    sent += await memberCare.sendWelcomeTips(db, now).catch((err) => {
      console.warn("welcome tips failed:", err);
      return 0;
    });
    sent += await memberCare.sendHeadQuietNotes(db, now).catch((err) => {
      console.warn("head quiet notes failed:", err);
      return 0;
    });
    // Your department: weekly report reminders, Monday summaries, red alerts, the month's best head of region.
    sent += await regionLoopIo.runRegionLoop(db, now).catch((err) => {
      console.warn("region loop failed:", err);
      return 0;
    });
    // Monthly highlights: the 1st from 10:00 Tashkent, once — every linked member.
    sent += await sendMonthlyHighlights({ db, send: tgSend, siteUrl: SITE_URL }).catch((err) => {
      console.warn("monthly highlights failed:", err);
      return 0;
    });
    console.log(`sendReminders: sent ${sent} reminder DM(s).`);
  },
);

/** Re-send snoozed reminders whose day has come (still open, still theirs). */
async function sendSnoozed(db, now) {
  const due = await db.collection("tgSnoozes").where("dueAt", "<=", now).limit(200).get();
  let sent = 0;
  for (const d of due.docs) {
    const z = d.data();
    // eslint-disable-next-line no-await-in-loop
    await d.ref.delete();
    // eslint-disable-next-line no-await-in-loop
    const ms = await db.collection("members").doc(String(z.memberId)).get();
    const m = ms.exists ? ms.data() : null;
    if (!m || isArchivedMember(m) || !m.telegramChatId) continue;
    const lang = i18n.langOf(m);
    const mine = (v) => v != null && [ms.id, m.uid].filter(Boolean).includes(String(v));
    let text = null;
    let rows = [];
    if (z.kind === "task" && z.projectId) {
      // eslint-disable-next-line no-await-in-loop
      const [ps, ts] = await Promise.all([db.collection("projects").doc(z.projectId).get(), db.collection("projects").doc(z.projectId).collection("tasks").doc(z.id).get()]);
      const task = ts.exists ? { id: ts.id, ...ts.data() } : null;
      if (!ps.exists || !task || !mine(task.assignedTo) || String(task.status || "").toLowerCase() === "done") continue;
      const project = { id: ps.id, ...ps.data() };
      text = tgActions.taskReminderText(task, project, SITE_URL, lang, { snoozed: true });
      rows = [[...(tgActions.taskDoneButton(project.id, task, lang) || []), ...(tgActions.snoozeButton({ projectId: project.id, task }, lang) || [])]];
    } else if (z.kind === "action") {
      // eslint-disable-next-line no-await-in-loop
      const as = await db.collection("actions").doc(z.id).get();
      const action = as.exists ? { id: as.id, ...as.data() } : null;
      if (!action || !mine(action.assignee) || action.done) continue;
      text = tgActions.actionReminderText(action, SITE_URL, lang, { snoozed: true });
      rows = [[...(tgActions.actionDoneButton(action, lang) || []), ...(tgActions.snoozeButton({ action }, lang) || [])]];
    }
    // eslint-disable-next-line no-await-in-loop
    if (text && await tgSend(m.telegramChatId, text, tgActions.keyboard(rows), lang)) sent += 1;
  }
  return sent;
}

/**
 * A new meeting action item → its assignee on Telegram, with a ✔️ Done button.
 * Called by the app right after creating one; acts only on the caller's own,
 * fresh action assigned to someone else, once (botState marker — action docs
 * can't take a server field: the rules' isValidAction lists their keys).
 */
exports.actionAssigned = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const id = String((request.data || {}).id || "");
  if (!bot.ID_RE.test(id)) throw new HttpsError("invalid-argument", "bad id");
  const db = admin.firestore();
  const uid = request.auth.uid;
  const callerSnap = await db.collection("members").doc(uid).get();
  if ((request.auth.token.approved !== true && request.auth.token.admin !== true) || (callerSnap.exists && isArchivedMember(callerSnap.data()))) {
    throw new HttpsError("permission-denied", "Not an active member.");
  }
  const snap = await db.collection("actions").doc(id).get();
  const action = snap.exists ? { id, ...snap.data() } : null;
  if (!bot.shouldNotifyAssignment({ action, callerId: uid, nowMs: Date.now() })) return { notified: false };
  try {
    await db.collection("botState").doc(`action-assigned-${id}`).create({ at: new Date().toISOString() });
  } catch {
    return { notified: false };
  }
  const toSnap = await db.collection("members").doc(String(action.assignee)).get();
  const to = toSnap.exists ? toSnap.data() : null;
  if (!to || isArchivedMember(to) || !to.telegramChatId) return { notified: false };
  const creator = callerSnap.exists ? callerSnap.data().name : "";
  const lang = i18n.langOf(to);
  const res = await deliver(db, String(action.assignee), to, bot.actionAssignedText(action, creator, SITE_URL, lang), tgActions.keyboard([tgActions.actionDoneButton(action, lang)]), { key: `action_${action.id}` });
  const ok = res !== null;
  return { notified: !!ok };
});


/**
 * Two hours before a live event: everyone going and its organiser get the time,
 * the place and a map link. Once per event (reminder2hSentAt).
 */
async function sendEventReminders(db, now) {
  const snap = await db.collection("events").where("date", "==", tashkentToday()).get();
  let sent = 0;
  for (const docSnap of snap.docs) {
    const e = { id: docSnap.id, ...docSnap.data() };
    if (!bot.shouldRemindEvent(e, now)) continue;
    // In quiet hours, wait for 08:00 unless the event itself is before then.
    if (delivery.waitForMorning(now, bot.tashkentTime(e.date, e.time))) continue;
    const fresh = await db.runTransaction(async (tx) => {
      const cur = await tx.get(docSnap.ref);
      if (!cur.exists || cur.data().reminder2hSentAt) return false;
      tx.update(docSnap.ref, { reminder2hSentAt: new Date().toISOString() });
      return true;
    });
    if (!fresh) continue;
    const ids = new Set([...(Array.isArray(e.going) ? e.going : []), e.organizer].filter(Boolean).map(String));
    await Promise.all([...ids].filter((x) => tgActions.ID_RE.test(x)).map(async (pid) => {
      const ms = await db.collection("members").doc(pid).get();
      const m = ms.exists ? ms.data() : null;
      if (!m || isArchivedMember(m) || !m.telegramChatId || !bot.wants(m, "reminders")) return;
      const lang = i18n.langOf(m);
      const text = notices.addWhy(bot.eventReminderText(e, SITE_URL, lang), lang, String(e.organizer) === pid ? "why.organiser" : "why.going");
      if (await tgSend(m.telegramChatId, text, tgActions.keyboard([bot.mapButton(e, lang)]), lang)) sent += 1;
    }));
  }
  return sent;
}

/**
 * Meeting check-in: about 15–20 minutes before a live meeting starts, its
 * attendees and organiser get "✅ I'm here". Presses fill the meeting's
 * `present` list (handleCheckInPress). Once per meeting (checkInSentAt).
 * Also the 2-hour event reminders and scheduled dashboard notices.
 */
exports.meetingCheckIns = onSchedule(
  { schedule: "every 15 minutes", secrets: [TELEGRAM_BOT_TOKEN] },
  async () => {
    const db = admin.firestore();
    const now = Date.now();
    const snap = await db.collection("meetings").where("date", "==", tashkentToday()).get();
    let sent = 0;
    for (const docSnap of snap.docs) {
      const m = { id: docSnap.id, ...docSnap.data() };
      if (!bot.shouldSendCheckIn(m, now)) continue;
      if (delivery.waitForMorning(now, bot.tashkentTime(m.date, m.startTime))) continue;
      const fresh = await db.runTransaction(async (tx) => {
        const cur = await tx.get(docSnap.ref);
        if (!cur.exists || cur.data().checkInSentAt) return false;
        tx.update(docSnap.ref, { checkInSentAt: new Date().toISOString() });
        return true;
      });
      if (!fresh) continue;
      await Promise.all(bot.meetingPeople(m).map(async (pid) => {
        const ms = await db.collection("members").doc(String(pid)).get();
        if (!ms.exists || isArchivedMember(ms.data()) || !ms.data().telegramChatId) return;
        const lang = i18n.langOf(ms.data());
        const rows = [bot.checkInButton(m, lang), String(m.organizer) === String(pid) ? null : bot.cantComeButton(m, lang)];
        if (await tgSend(ms.data().telegramChatId, bot.checkInText(m, SITE_URL, lang), tgActions.keyboard(rows), lang)) sent += 1;
      }));
    }
    sent += await sendEventReminders(db, now).catch((err) => { console.warn("event reminders failed:", err); return 0; });
    // Dashboard notices ticked for Telegram go out when they start.
    sent += await sendDueNotices(db, now).catch((err) => { console.warn("notices failed:", err); return 0; });
    if (sent) console.log(`meetingCheckIns: sent ${sent} prompt(s) / reminder(s).`);
  },
);

/**
 * Morning brief — every day 08:00 Tashkent: each linked member's day (due
 * tasks and action items with ✔️ buttons, today's meetings and events), only
 * when there's something, and not for members who turned it off
 * (morningBrief === false). Once per day (botState marker). functions/morningBrief.js.
 */
exports.morningBrief = onSchedule(
  { schedule: "0 8 * * *", timeZone: "Asia/Tashkent", secrets: [TELEGRAM_BOT_TOKEN] },
  async () => {
    const db = admin.firestore();
    // Last night's held messages first, then the day's brief.
    const held = await flushHeld(db).catch((err) => { console.warn("flushHeld failed:", err); return 0; });
    const sent = held + await morning.sendMorningBriefs({ db, send: tgSend, siteUrl: SITE_URL })
      + await deptGroups.sendGroupSummaries(db, "morning").catch((err) => { console.warn("group mornings:", err); return 0; });
    console.log(`morningBrief: sent ${sent} message(s).`);
  },
);

// Browser reminders to connect Telegram — the only thing web pushes are used
// for (functions/pushNudge.js decides; members opt in from the dashboard).
// 11:20 Tashkent: daytime, and away from the morning brief.
exports.pushNudges = onSchedule({ schedule: "20 11 * * *", timeZone: "Asia/Tashkent" }, async () => {
  const db = admin.firestore();
  const subs = await db.collection("pushSubs").get();
  if (subs.empty) return;
  const msg = pushNudge.nudgeMessage(SITE_URL);
  const now = Date.now();
  let sent = 0;
  let dropped = 0;
  for (const subDoc of subs.docs) {
    const uid = subDoc.id;
    const sub = subDoc.data();
    const stateRef = db.collection("pushNudges").doc(uid);
    const drop = () => Promise.all([subDoc.ref.delete(), stateRef.delete()]).then(() => { dropped += 1; });
    try {
      // eslint-disable-next-line no-await-in-loop
      const [memberDoc, stateSnap] = await Promise.all([findOwnMemberDoc(db, uid, null), stateRef.get()]);
      const state = stateSnap.exists ? stateSnap.data() : {};
      if (!stateSnap.exists) {
        // First time we see it: remember when it started, so re-saving tokens
        // later doesn't move the first reminder.
        // eslint-disable-next-line no-await-in-loop
        await stateRef.set({ sent: 0, startedAt: sub.updatedAt || FieldValue.serverTimestamp() });
        state.startedAt = sub.updatedAt;
      }
      const member = memberDoc ? memberDoc.data() : null;
      const { action } = pushNudge.nudgeDecision({ member, sub, state, now });
      if (action === "drop") { await drop(); continue; } // eslint-disable-line no-await-in-loop
      if (action !== "send") continue;
      const tokens = sub.tokens.filter((x) => typeof x === "string" && x).slice(0, 5);
      // Data only: the dashboard's service worker shows it and opens the link.
      // eslint-disable-next-line no-await-in-loop
      const res = await getMessaging().sendEachForMulticast({
        tokens,
        data: { title: msg.title, body: msg.body, link: msg.link, tag: "connect-telegram" },
        webpush: { headers: { TTL: String(2 * 86400), Urgency: "normal" } },
      });
      const dead = tokens.filter((_, i) => !res.responses[i].success && pushNudge.isDeadToken(res.responses[i].error?.code));
      if (res.successCount > 0) {
        sent += 1;
        // eslint-disable-next-line no-await-in-loop
        await stateRef.set({ sent: (Number(state.sent) || 0) + 1, lastSentAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      if (dead.length === tokens.length) await drop(); // eslint-disable-line no-await-in-loop
      else if (dead.length) await subDoc.ref.update({ tokens: tokens.filter((x) => !dead.includes(x)) }); // eslint-disable-line no-await-in-loop
    } catch (err) {
      console.warn(`pushNudges: ${uid} skipped:`, err?.code || err?.message || err);
    }
  }
  console.log(`pushNudges: sent ${sent}, dropped ${dropped} of ${subs.size}.`);
});
