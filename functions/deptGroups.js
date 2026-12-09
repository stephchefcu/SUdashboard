// Department Telegram groups — the I/O (decisions are pure in groups.js).
//
// tgGroups/{chatId}      server-only: the group, its department and settings.
// tgGroupInfo/{key}      what the dashboard shows (approved members may read;
//                        no chat id — key is a hash of it). Written only here.
// botState/gpost-…       "already posted" markers (create(), so never twice).
//
// The bot learns it was added / removed from Telegram's my_chat_member update.
// Setup runs in the head's private chat (handlePress); the dashboard edits the
// same settings through telegramGroupUpdate. Posting: postItemOnce (new events,
// projects, meetings, announcements), sendGroupSummaries (08:00 morning post,
// Monday digest), postBirthdays / postKudos, and /today /tasks /week.

const { givenName } = require("./names");
const crypto = require("crypto");
const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const {
  SITE_URL, TELEGRAM_BOT_TOKEN, tgSendMsg, tgCall, sanitizeTgHtml, escapeHtml, findOwnMemberDoc, isArchivedMember, tgDashboardFooter,
} = require("./shared");
const groups = require("./groups");
const delivery = require("./delivery");
const notices = require("./notices");
const tgActions = require("./telegramActions");
const bot = require("./telegramBot");
const i18n = require("./i18n");
const noticeBoard = require("./noticeBoard");
const { birthdayOn } = require("./social");

const keyOf = (chatId) => crypto.createHash("sha256").update(String(chatId)).digest("hex").slice(0, 16);
const KEY_RE = /^[0-9a-f]{16}$/;
const groupsCol = (db) => db.collection("tgGroups");
const infoCol = (db) => db.collection("tgGroupInfo");
const tashkentDay = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const langOf = (g) => (i18n.LANGS.includes(g && g.lang) ? g.lang : "en");
const itemRoute = (col, id) => (col === "projects" ? `/app/projects/${encodeURIComponent(id)}` : `/app/${col}?open=${encodeURIComponent(id)}`);

/** Merge `patch` into the group and mirror it for the dashboard, in one transaction. */
async function saveGroup(db, chatId, patch) {
  const ref = groupsCol(db).doc(String(chatId));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.exists ? snap.data() : {};
    const next = { ...cur, ...patch, chatId: String(chatId), key: cur.key || keyOf(chatId), updatedAt: new Date().toISOString() };
    tx.set(ref, next);
    tx.set(infoCol(db).doc(next.key), groups.infoOf(next));
    return next;
  });
}

async function removeGroup(db, chatId) {
  const ref = groupsCol(db).doc(String(chatId));
  const snap = await ref.get();
  if (!snap.exists) return null;
  const g = snap.data();
  await Promise.all([ref.delete(), infoCol(db).doc(g.key || keyOf(chatId)).delete()]);
  if (g.kind === "su") await unlinkSuGroup(db, chatId);
  return g;
}

/** The main SU group (botState/telegramGroup, settings/telegramGroup) — the older single-group link. */
async function linkSuGroup(db, chatId, title, memberId) {
  await db.collection("botState").doc("telegramGroup").set({ chatId: String(chatId), title: String(title || "").slice(0, 120), linkedBy: memberId, at: new Date().toISOString() });
  await db.collection("settings").doc("telegramGroup").set({ linked: true, linkedAt: new Date().toISOString() }, { merge: true });
}
async function unlinkSuGroup(db, chatId) {
  const st = await db.collection("botState").doc("telegramGroup").get();
  if (st.exists && String(st.data().chatId) === String(chatId)) await db.collection("settings").doc("telegramGroup").set({ linked: false }, { merge: true });
}

async function loadDepartments(db) {
  const snap = await db.collection("departments").get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
async function loadMembers(db) {
  const snap = await db.collection("members").get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id }));
}
async function activeGroups(db) {
  const snap = await groupsCol(db).where("status", "==", "active").get();
  return snap.docs.map((d) => d.data());
}

/** Once per (marker id): false if it was already there. */
async function claimOnce(db, id) {
  try {
    await db.collection("botState").doc(id).create({ at: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}

/** Send to a group, or hold it till 08:00 if the group asked for quiet nights. */
async function sendToGroup(db, group, text, markup, { now = Date.now(), hold = true } = {}) {
  if (hold && group.quiet === true && delivery.isQuiet(now)) {
    const ref = db.collection("tgHeld").doc(`group_${group.chatId}`);
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const items = (snap.exists && snap.data().items) || [];
      tx.set(ref, { items: delivery.holdItem(items, { key: null, text, markup: markup ? JSON.stringify(markup) : null, record: null, at: now }) });
    });
    return "held";
  }
  return tgSendMsg(group.chatId, text, markup, langOf(group));
}

/* ---------- Added to / removed from a group ---------- */

async function onMembership(db, upd) {
  const chat = upd && upd.chat;
  if (!bot.isGroupChat(chat)) return;
  const chatId = String(chat.id);
  const status = upd.new_chat_member && upd.new_chat_member.status;
  if (["member", "administrator"].includes(status)) {
    const snap = await groupsCol(db).doc(chatId).get();
    if (snap.exists && snap.data().status === "active") {
      await saveGroup(db, chatId, { title: chat.title || snap.data().title || "" });
      return;
    }
    await saveGroup(db, chatId, { title: chat.title || "", status: "pending", addedAt: new Date().toISOString() });
    await tgSendMsg(chatId, groups.welcomeText(), groups.welcomeKeyboard(chatId));
  } else if (["left", "kicked"].includes(status)) {
    await removeGroup(db, chatId);
    await unlinkSuGroup(db, chatId);
  }
}

/** A group upgraded to a supergroup gets a new chat id: move its settings. */
async function migrate(db, oldId, newId) {
  const snap = await groupsCol(db).doc(String(oldId)).get();
  if (snap.exists) {
    const g = snap.data();
    await removeGroup(db, oldId);
    // eslint-disable-next-line no-unused-vars
    const { key, ...rest } = g;
    await saveGroup(db, newId, { ...rest, chatId: String(newId) });
    if (g.kind === "su") await linkSuGroup(db, newId, g.title, g.setupBy || null);
  }
  const st = await db.collection("botState").doc("telegramGroup").get();
  if (st.exists && String(st.data().chatId) === String(oldId)) await db.collection("botState").doc("telegramGroup").set({ chatId: String(newId) }, { merge: true });
}

/* ---------- The setup menu (buttons w:…) ---------- */

const editMenu = (cq, menu) => tgCall("editMessageText", {
  chat_id: cq.message.chat.id, message_id: cq.message.message_id, text: sanitizeTgHtml(menu.text), parse_mode: "HTML",
  disable_web_page_preview: true, reply_markup: menu.markup || { inline_keyboard: [] },
});

/** A press on ⚙️ Set up (in the group) or on the menu (in the presser's private chat). `ctx` is linkedMember's. */
async function handlePress(db, cq, parsed, ctx, answer) {
  const { member, isAdmin } = ctx;
  const chatId = parsed.chatId;
  const snap = await groupsCol(db).doc(chatId).get();
  if (!snap.exists) return answer("I'm not in that group any more. Add me again, or send /setup there.");
  const group = snap.data();
  const departments = await loadDepartments(db);
  const denial = groups.setupDenial({ isAdmin, member, group, departments, deptId: parsed.op === "dept" ? parsed.arg : null });
  if (denial) return tgCall("answerCallbackQuery", { callback_query_id: cq.id, text: groups.DENIAL_REPLY[denial], show_alert: true });

  if (parsed.op === "start") {
    const menu = groups.setupMenu(group, departments, { isAdmin, member });
    const id = await tgSendMsg(member.telegramChatId, menu.text, menu.markup);
    return answer(id === null ? "I couldn't message you — open a private chat with me, press Start, then try again." : "I've sent you the setup in our private chat.");
  }
  const inPrivate = cq.message && cq.message.chat && cq.message.chat.type === "private";
  if (!inPrivate) return answer("Open the setup in our private chat.");

  if (parsed.op === "unlink") {
    await removeGroup(db, chatId);
    await tgSendMsg(chatId, i18n.t(langOf(group), "g.stop"));
    await editMenu(cq, { text: `🔕 Unlinked <b>${escapeHtml(group.title || "the group")}</b>. Send /setup there to set it up again.` });
    return answer("Unlinked");
  }
  if (parsed.op === "change") {
    await editMenu(cq, groups.setupMenu(group, departments, { isAdmin, member, step: "dept" }));
    return answer("");
  }
  const patch = groups.applyGroupOp(group, parsed, departments);
  if (!patch) return answer("Choose a department first.");
  const wasActive = group.status === "active";
  const wasSu = group.kind === "su";
  const next = await saveGroup(db, chatId, { ...patch, setupBy: member.id, setupByName: member.name || "" });
  if (patch.kind === "su" && !wasSu) {
    await linkSuGroup(db, chatId, group.title, member.id);
    await tgSendMsg(chatId, "✅ Linked as the main Student Union group. New events and announcements will be posted here. Admins can change this in the dashboard → Settings → Telegram group.");
  } else if (wasSu && patch.kind === "dept") {
    await unlinkSuGroup(db, chatId);
  }
  if (parsed.op === "done") {
    if (!wasActive && next.kind !== "su") await tgSendMsg(chatId, groups.doneText(next, member.name), null, langOf(next));
    await editMenu(cq, { text: `✅ Saved. <b>${escapeHtml(next.title || "The group")}</b> is set up. Send /settings in the group to change it, or use the dashboard.` });
    return answer("Saved");
  }
  await editMenu(cq, groups.setupMenu(next, departments, { isAdmin, member }));
  return answer("");
}

/* ---------- Commands in a group ---------- */

const RANGE = { today: "today", week: "week", tasks: "tasks" };

/** /setup /settings /unlink (head or admin) and /today /week /tasks (anyone in the group). */
async function handleGroupCommand(db, msg, cmd, getCtx) {
  const chatId = String(msg.chat.id);
  const snap = await groupsCol(db).doc(chatId).get();
  let group = snap.exists ? snap.data() : null;

  if (["setup", "settings", "unlink"].includes(cmd.cmd)) {
    const ctx = await getCtx();
    const departments = await loadDepartments(db);
    const denial = ctx.refusal ? "not-linked" : groups.setupDenial({ isAdmin: ctx.isAdmin, member: ctx.member, group, departments });
    if (denial) return tgSendMsg(chatId, groups.DENIAL_REPLY[denial]);
    if (cmd.cmd === "unlink") {
      if (group) await removeGroup(db, chatId);
      return tgSendMsg(chatId, i18n.t(langOf(group), "g.stop"));
    }
    if (!group) group = await saveGroup(db, chatId, { title: msg.chat.title || "", status: "pending", addedAt: new Date().toISOString() });
    const menu = groups.setupMenu(group, departments, { isAdmin: ctx.isAdmin, member: ctx.member });
    const id = await tgSendMsg(ctx.member.telegramChatId, menu.text, menu.markup);
    const name = escapeHtml(givenName(ctx.member.name, "you"));
    return tgSendMsg(chatId, id === null ? "I couldn't message you — open a private chat with me, press Start, then try again." : `⚙️ I've sent the settings to ${name} in a private chat.`);
  }

  if (cmd.cmd === "task") return startTask(db, msg, cmd, group, getCtx);

  const range = RANGE[cmd.cmd];
  if (!range) return null;
  if (!group || group.status !== "active" || !group.deptId) {
    return group && group.kind === "su" ? null : tgSendMsg(chatId, i18n.t(langOf(group), "g.notSetUp"));
  }
  // One answer per 10 s per group: a busy group can't make me read everything in a loop.
  const now = Date.now();
  if (group.lastCmdAt && now - group.lastCmdAt < 10e3) return null;
  await groupsCol(db).doc(chatId).set({ lastCmdAt: now }, { merge: true });
  const today = tashkentDay(now);
  const [members, data] = await Promise.all([loadMembers(db), loadRange(db, today)]);
  const text = groups.deptSummary({ group, members, data, range, today, weekEnd: addDays(today, 6), siteUrl: SITE_URL, nowMs: now, onDemand: true });
  return tgSendMsg(chatId, text, null, langOf(group));
}

/** Open tasks of live projects, and meetings / events from today on. */
async function loadRange(db, today) {
  const [projects, meetingsSnap, eventsSnap] = await Promise.all([
    db.collection("projects").where("status", "in", tgActions.JOINABLE).get(),
    db.collection("meetings").where("date", ">=", today).get(),
    db.collection("events").where("date", ">=", today).get(),
  ]);
  const tasks = [];
  await Promise.all(projects.docs.map(async (p) => {
    const ts = await p.ref.collection("tasks").get();
    ts.docs.forEach((d) => {
      const k = d.data();
      if (String(k.status || "").toLowerCase() !== "done") tasks.push({ id: d.id, ...k, projectId: p.id, projectTitle: p.data().title });
    });
  }));
  return {
    tasks,
    meetings: meetingsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    events: eventsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
}

/* ---------- Posting ---------- */

/**
 * A new live item → each department group it belongs to (groups.postsTo), once
 * per group. Returns [{ c, m, l }] of sent messages (events record them so the
 * "N going" button and a cancellation can update them).
 */
async function postItemOnce(db, col, item, { now = Date.now() } = {}) {
  if (!item || !item.id || !["events", "projects", "meetings", "announcements", "notices"].includes(col)) return [];
  // Admin notices use the groups' "announcements" switch (labelled "Admin notices").
  const gs = (await activeGroups(db)).filter((g) => groups.wantsPost(g, col === "notices" ? "announcements" : col));
  if (!gs.length) return [];
  const members = await loadMembers(db);
  const sent = [];
  for (const g of gs) {
    if (!groups.postsTo(col, item, groups.deptPeople(members, g.department))) continue;
    // eslint-disable-next-line no-await-in-loop
    if (!await claimOnce(db, `gpost-${col}-${item.id}-${g.key}`)) continue;
    const lang = langOf(g);
    let text;
    let markup = null;
    if (col === "events") {
      text = tgActions.eventAnnouncementText(item, SITE_URL, lang);
      markup = bot.rsvpCountKeyboard(item, (item.going || []).length, lang);
    } else if (col === "announcements") {
      text = bot.groupAnnouncementText(item, SITE_URL);
    } else if (col === "notices") {
      text = noticeBoard.noticeText(item, SITE_URL, i18n.t(lang, "notice.from"));
    } else {
      text = notices.buildNotice({ lang, col, item, action: "created", nowMs: now }).text + tgDashboardFooter(itemRoute(col, item.id));
    }
    // eslint-disable-next-line no-await-in-loop
    const id = await sendToGroup(db, g, text, markup, { now });
    if (id && id !== "held") sent.push({ c: g.chatId, m: id, l: lang });
  }
  return sent;
}

/** Load the item, then postItemOnce — for callers that only have an id. */
async function postByIdOnce(db, col, id) {
  if (!tgActions.ID_RE.test(String(id || ""))) return [];
  const snap = await db.collection(col).doc(String(id)).get();
  return snap.exists ? postItemOnce(db, col, { id: snap.id, ...snap.data() }) : [];
}

/**
 * 08:00 "Today in …" (kind "morning") or Monday's "This week in …" (kind
 * "digest"), once per group and day. In the morning run, a group with the
 * event-day switch on also gets each of today's events as its own post with
 * I'm going — and those events leave the summary, so nothing is said twice.
 */
async function sendGroupSummaries(db, kind, now = Date.now()) {
  const morning = kind === "morning";
  const gs = (await activeGroups(db)).filter((g) => groups.wantsPost(g, kind) || (morning && groups.wantsPost(g, "eventday")));
  if (!gs.length) return 0;
  const today = tashkentDay(now);
  const [members, data] = await Promise.all([loadMembers(db), loadRange(db, today)]);
  // Overdue tasks count in the morning post too: loadRange has every open task.
  let sent = 0;
  for (const g of gs) {
    const eventDay = morning && groups.wantsPost(g, "eventday");
    // eslint-disable-next-line no-await-in-loop
    if (groups.wantsPost(g, kind) && await claimOnce(db, `g${kind}-${g.key}-${today}`)) {
      const text = groups.deptSummary({
        group: g, members, data, range: morning ? "today" : "week", today, weekEnd: addDays(today, 6), siteUrl: SITE_URL, nowMs: now, skipEvents: eventDay,
      });
      // eslint-disable-next-line no-await-in-loop
      if (text && await sendToGroup(db, g, text, null, { now, hold: false })) sent += 1;
    }
    // eslint-disable-next-line no-await-in-loop
    if (eventDay) sent += await postEventDay(db, g, members, data.events, today);
  }
  return sent;
}

/** Today's events of the group's department, one post each with I'm going (the count updates as people tap). */
async function postEventDay(db, g, members, events, today) {
  let sent = 0;
  const lang = langOf(g);
  for (const e of groups.eventsToday(events, groups.deptPeople(members, g.department), today)) {
    // eslint-disable-next-line no-await-in-loop
    if (!await claimOnce(db, `geventday-${e.id}-${g.key}`)) continue;
    const text = groups.eventDayText(g, e) + tgDashboardFooter(itemRoute("events", e.id));
    // eslint-disable-next-line no-await-in-loop
    const id = await tgSendMsg(g.chatId, text, bot.rsvpCountKeyboard(e, (e.going || []).length, lang), lang);
    if (!id) continue;
    sent += 1;
    // Recorded like the "New event" post, so a tap's count and a cancellation update it too.
    // eslint-disable-next-line no-await-in-loop
    await db.collection("tgMessages").doc(`event_${e.id}`).set({ groups: FieldValue.arrayUnion({ c: g.chatId, m: id, l: lang }), at: Date.now() }, { merge: true });
  }
  return sent;
}

/* ---------- /task: a message in the group becomes a task ---------- */

/** /task (as a reply, or with a name): ask the sender which of their department projects it's for. */
async function startTask(db, msg, cmd, group, getCtx) {
  const chatId = String(msg.chat.id);
  const lang = langOf(group);
  if (!group || group.status !== "active" || !group.deptId) {
    return group && group.kind === "su" ? null : tgSendMsg(chatId, i18n.t(lang, "g.notSetUp"));
  }
  const ctx = await getCtx();
  if (ctx.refusal) return tgSendMsg(chatId, tgActions.REFUSAL_REPLY[ctx.refusal] || groups.DENIAL_REPLY["not-linked"]);
  const spec = groups.taskFromCommand(cmd.args, msg.reply_to_message);
  if (!spec) return tgSendMsg(chatId, i18n.t(lang, "g.taskHow"), null, lang);

  const [members, projectsSnap] = await Promise.all([
    loadMembers(db), db.collection("projects").where("status", "in", tgActions.JOINABLE).get(),
  ]);
  const projects = projectsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const choices = groups.taskProjectChoices(projects, groups.deptPeople(members, group.department), ctx.member, ctx.isAdmin);
  if (!choices.length) return tgSendMsg(chatId, i18n.t(lang, "g.taskNoProject", { dept: escapeHtml(group.department || "") }), null, lang);

  // The replied-to message's author is the natural assignee — if they're an active,
  // linked member (checked again against the chosen project when it's picked).
  const from = msg.reply_to_message && msg.reply_to_message.from;
  const author = from && !from.is_bot ? members.find((m) => String(m.telegramChatId || "") === String(from.id) && !isArchivedMember(m)) : null;
  const id = crypto.randomBytes(6).toString("hex");
  await db.collection("botState").doc(`gtask-${id}`).set({
    chatId, by: ctx.member.id, title: spec.title, details: spec.details, dept: group.department || "",
    assignee: author ? { key: String(author.id), id: author.id, uid: author.uid || null, name: author.name || "" } : null,
    choices: choices.map((p) => ({ id: p.id, title: p.title || "" })), at: Date.now(),
  });
  const text = i18n.t(lang, "g.taskPick", { title: escapeHtml(spec.title), name: escapeHtml(givenName(ctx.member.name, "")) });
  return tgSendMsg(chatId, text, groups.taskPickKeyboard(id, choices), lang);
}

/** A press on the /task picker: v:<id>:<n|x>. Re-checked: the sender only, fresh, on a project they may still write to. */
async function handleTaskPick(db, cq, parsed, ctx, answer) {
  const ref = db.collection("botState").doc(`gtask-${parsed.id}`);
  const snap = await ref.get();
  const pending = snap.exists ? snap.data() : null;
  const choice = pending && parsed.pick !== "x" ? (pending.choices || [])[Number(parsed.pick)] : null;
  const gsnap = pending ? await groupsCol(db).doc(String(pending.chatId)).get() : null;
  const group = gsnap && gsnap.exists ? gsnap.data() : { lang: "en", department: pending && pending.dept };
  const lang = langOf(group);
  const edit = (text) => {
    const out = delivery.footerToButton(text, null, cq.message.chat.id, SITE_URL, lang);
    return tgCall("editMessageText", {
      chat_id: cq.message.chat.id, message_id: cq.message.message_id, text: sanitizeTgHtml(out.text), parse_mode: "HTML",
      disable_web_page_preview: true, reply_markup: out.markup || { inline_keyboard: [] },
    });
  };
  if (choice && !tgActions.ID_RE.test(String(choice.id))) return answer("That project isn't available.");
  const projectRef = choice ? db.collection("projects").doc(String(choice.id)) : null;

  const result = await db.runTransaction(async (tx) => {
    const pSnap = projectRef ? await tx.get(projectRef) : null;
    const all = projectRef ? await tx.get(projectRef.collection("tasks")) : null;
    const project = pSnap && pSnap.exists ? { id: pSnap.id, ...pSnap.data() } : null;
    const d = groups.decideTaskPick({ pending, pick: parsed.pick, member: ctx.member, isAdmin: ctx.isAdmin, project });
    if (!d.ok) return d;
    const a = pending.assignee;
    const onIt = a && groups.taskProjectChoices([project], new Set([a.key, a.id, a.uid].filter(Boolean).map(String)), { id: a.id, uid: a.uid }, false).length > 0;
    const nowIso = new Date().toISOString();
    const taskId = `task-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
    const task = groups.newGroupTask({ id: taskId, title: pending.title, details: pending.details, assignee: onIt ? a.key : "", dept: pending.dept, nowIso });
    tx.set(projectRef.collection("tasks").doc(taskId), task);
    if (!project.progressManual) {
      const progress = tgActions.progressFromTasks([...all.docs.map((t) => t.data()), task]);
      if (progress !== null && progress !== project.progress) tx.update(projectRef, { progress });
    }
    tx.delete(ref);
    return { ...d, taskId, task, assigneeId: onIt ? a.id : null, assigneeName: onIt ? a.name : "" };
  });

  if (result.cancel) {
    await ref.delete().catch(() => {});
    await edit("✖️");
    return answer(result.reply);
  }
  if (!result.ok) return tgCall("answerCallbackQuery", { callback_query_id: cq.id, text: result.reply, show_alert: true });
  await edit(groups.taskAddedText(group, { title: pending.title, projectTitle: result.project.title || "", assigneeName: result.assigneeName })
    + tgDashboardFooter(`/app/projects/${encodeURIComponent(result.project.id)}?task=${encodeURIComponent(result.taskId)}`));
  // Someone else was given it: tell them privately, in their language, with ✔️ Done.
  if (result.assigneeId && String(result.assigneeId) !== String(ctx.member.id)) {
    await tellAssignee(db, result, ctx.member, pending.dept).catch((e) => console.warn("task assignee note:", e));
  }
  return answer(result.reply);
}

/** "📝 New task for you" to the assignee of a /task (quiet hours apply — deliver() holds it till 08:00). */
async function tellAssignee(db, result, by, dept) {
  const snap = await db.collection("members").doc(String(result.assigneeId)).get();
  const m = snap.exists ? snap.data() : null;
  if (!m || !m.telegramChatId || isArchivedMember(m)) return;
  const lang = i18n.langOf(m);
  const text = groups.taskForYouText(lang, { title: result.task.title, projectTitle: result.project.title || "", byName: by.name, dept })
    + tgDashboardFooter(`/app/projects/${encodeURIComponent(result.project.id)}?task=${encodeURIComponent(result.taskId)}`);
  const done = tgActions.taskDoneButton(result.project.id, result.task, lang);
  // Required here: telegram.js requires this module (deliver lives there).
  await require("./telegram").deliver(db, snap.id, m, text, done ? { inline_keyboard: [done] } : null, { key: `gtask_${result.taskId}` });
}

/* ---------- Thursday deadlines, Friday wins ---------- */

/** Every task of these projects (with its project's title). */
async function tasksOf(projectDocs) {
  const out = [];
  await Promise.all(projectDocs.map(async (p) => {
    const ts = await p.ref.collection("tasks").get();
    ts.docs.forEach((d) => out.push({ id: d.id, ...d.data(), projectId: p.id, projectTitle: p.data().title }));
  }));
  return out;
}

/**
 * Called by the hourly job: Thursday (from 12:00) the deadlines post — and the
 * head's private by-person list — and Friday (from 17:00) the week's wins.
 * Once per group and day (botState markers); nothing for an empty week.
 */
async function sendWeeklyGroupPosts(db, now = Date.now()) {
  const kinds = ["deadlines", "wins"].filter((k) => groups.weeklyPostDue(k, now));
  if (!kinds.length) return 0;
  const all = await activeGroups(db);
  const today = tashkentDay(now);
  let sent = 0;
  for (const kind of kinds) {
    const gs = all.filter((g) => groups.wantsPost(g, kind));
    if (!gs.length) continue;
    // eslint-disable-next-line no-await-in-loop
    const members = await loadMembers(db);
    // eslint-disable-next-line no-await-in-loop
    const data = kind === "deadlines" ? { tasks: (await loadRange(db, today)).tasks } : await loadWeek(db, today);
    // eslint-disable-next-line no-await-in-loop
    const departments = kind === "deadlines" ? await loadDepartments(db) : [];
    for (const g of gs) {
      // eslint-disable-next-line no-await-in-loop
      if (!await claimOnce(db, `g${kind}-${g.key}-${today}`)) continue;
      const text = kind === "deadlines"
        ? groups.deadlineHeadsUp({ group: g, members, tasks: data.tasks, today, siteUrl: SITE_URL, nowMs: now })
        : groups.weeklyWins({ group: g, members, data, today, siteUrl: SITE_URL });
      // eslint-disable-next-line no-await-in-loop
      if (text && await sendToGroup(db, g, text, null, { now, hold: false })) sent += 1;
      // eslint-disable-next-line no-await-in-loop
      if (kind === "deadlines") sent += await sendHeadNote(db, g, departments, members, data.tasks, today);
    }
  }
  return sent;
}

/** The department head's private by-person list, once per department and day. */
async function sendHeadNote(db, g, departments, members, tasks, today) {
  const dept = departments.find((d) => d.id === g.deptId);
  const head = dept && dept.headId ? members.find((m) => [m.id, m.uid].filter(Boolean).map(String).includes(String(dept.headId))) : null;
  if (!head || !head.telegramChatId || isArchivedMember(head)) return 0;
  const text = groups.deadlineHeadNote({ department: g.department, members, tasks, today });
  if (!text || !await claimOnce(db, `gdeadhead-${dept.id}-${today}`)) return 0;
  return (await tgSendMsg(head.telegramChatId, text + tgDashboardFooter(`/app/departments/${encodeURIComponent(g.department || "")}`))) ? 1 : 0;
}

/** This week so far (from Monday, Tashkent): tasks with doneAt, finished projects, events, thank-yous. */
async function loadWeek(db, today) {
  const monday = groups.mondayOf(today);
  const since = new Date(Date.parse(`${monday}T00:00:00+05:00`));
  const [open, finished, events, kudos] = await Promise.all([
    db.collection("projects").where("status", "in", tgActions.JOINABLE).get(),
    db.collection("projects").where("completedAt", ">=", since.toISOString()).get(),
    db.collection("events").where("date", ">=", monday).get(),
    db.collection("kudos").where("createdAt", ">=", since).get(),
  ]);
  const byId = new Map([...open.docs, ...finished.docs].map((d) => [d.id, d]));
  return {
    tasks: await tasksOf([...byId.values()]),
    projects: finished.docs.map((d) => ({ id: d.id, ...d.data() })),
    events: events.docs.map((d) => ({ id: d.id, ...d.data() })),
    kudos: kudos.docs.map((d) => ({ to: d.data().to })),
  };
}

/** 🎂 in each birthday person's department groups, once a day. */
async function postBirthdays(db, now = Date.now()) {
  if (new Date(now + 5 * 3600e3).getUTCHours() < 9) return 0;
  const gs = (await activeGroups(db)).filter((g) => groups.wantsPost(g, "celebrations"));
  if (!gs.length || !await claimOnce(db, `gbirthdays-${tashkentDay(now)}`)) return 0;
  const members = (await loadMembers(db)).filter((m) => !isArchivedMember(m) && m.name && birthdayOn(m, now));
  let sent = 0;
  for (const m of members) {
    for (const g of gs.filter((x) => x.department && x.department === m.department)) {
      // eslint-disable-next-line no-await-in-loop
      if (await sendToGroup(db, g, groups.birthdayText(g, m), null, { now })) sent += 1;
    }
  }
  return sent;
}

/** 🙏 in the thanked person's department groups. `kudos`: { from, to, message }. */
async function postKudos(db, kudos, now = Date.now()) {
  const gs = (await activeGroups(db)).filter((g) => groups.wantsPost(g, "celebrations"));
  if (!gs.length || !kudos) return 0;
  const [fromSnap, toSnap] = await db.getAll(db.collection("members").doc(String(kudos.from)), db.collection("members").doc(String(kudos.to)));
  const to = toSnap.exists ? toSnap.data() : null;
  if (!to || isArchivedMember(to) || !to.department) return 0;
  const fromName = fromSnap.exists ? fromSnap.data().name : "";
  let sent = 0;
  for (const g of gs.filter((x) => x.department === to.department)) {
    // eslint-disable-next-line no-await-in-loop
    if (await sendToGroup(db, g, groups.kudosGroupText(g, fromName, to.name, kudos.message), null, { now })) sent += 1;
  }
  return sent;
}

/* ---------- The dashboard's controls ---------- */

/**
 * Settings → Telegram groups and a department's page: switch a post kind,
 * change the language or quiet nights, or unlink. The caller is re-checked
 * like a bot press: an active approved member (fresh from Auth, not the token)
 * who is an admin or the head of the group's department.
 */
exports.telegramGroupUpdate = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const { key, op, arg } = request.data || {};
  if (!KEY_RE.test(String(key || "")) || !["post", "lang", "quiet", "unlink"].includes(op)) throw new HttpsError("invalid-argument", "bad request");
  if (op === "post" && !groups.POST_KEYS.has(arg)) throw new HttpsError("invalid-argument", "bad post kind");
  if (op === "lang" && !i18n.LANGS.includes(arg)) throw new HttpsError("invalid-argument", "bad language");
  const db = admin.firestore();
  const found = await groupsCol(db).where("key", "==", String(key)).limit(1).get();
  if (found.empty) throw new HttpsError("not-found", "That group isn't linked any more.");
  const group = found.docs[0].data();

  const [userRecord, memberSnap, departments] = await Promise.all([
    admin.auth().getUser(request.auth.uid).catch(() => null),
    findOwnMemberDoc(db, request.auth.uid, request.auth.token.email),
    loadDepartments(db),
  ]);
  // uid = the caller's verified account, never the doc's own `uid` field (guards.memberOwnsAccount).
  const member = memberSnap ? { id: memberSnap.id, ...memberSnap.data(), uid: request.auth.uid } : null;
  if (tgActions.memberDenialReason(member, userRecord)) throw new HttpsError("permission-denied", "Active members only.");
  const isAdmin = ((userRecord && userRecord.customClaims) || {}).admin === true;
  if (groups.setupDenial({ isAdmin, member, group, departments })) throw new HttpsError("permission-denied", "Only the department's head or an admin can change this group.");

  if (op === "unlink") {
    await removeGroup(db, group.chatId);
    await tgSendMsg(group.chatId, i18n.t(langOf(group), "g.stop"));
    return { ok: true, unlinked: true };
  }
  const patch = groups.applyGroupOp(group, { op, arg }, departments);
  await saveGroup(db, group.chatId, { ...patch, setupBy: member.id, setupByName: member.name || "" });
  return { ok: true };
});

module.exports = {
  ...exports, keyOf, saveGroup, removeGroup, onMembership, migrate, handlePress, handleGroupCommand,
  postItemOnce, postByIdOnce, sendGroupSummaries, postBirthdays, postKudos, sendToGroup,
  handleTaskPick, sendWeeklyGroupPosts,
};
