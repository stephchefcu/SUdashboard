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

/** 08:00 "Today in …" (kind "morning") or Monday's "This week in …" (kind "digest"), once per group and day. */
async function sendGroupSummaries(db, kind, now = Date.now()) {
  const gs = (await activeGroups(db)).filter((g) => groups.wantsPost(g, kind));
  if (!gs.length) return 0;
  const today = tashkentDay(now);
  const [members, data] = await Promise.all([loadMembers(db), loadRange(db, today)]);
  // Overdue tasks count in the morning post too: loadRange has every open task.
  let sent = 0;
  for (const g of gs) {
    // eslint-disable-next-line no-await-in-loop
    if (!await claimOnce(db, `g${kind}-${g.key}-${today}`)) continue;
    const text = groups.deptSummary({ group: g, members, data, range: kind === "morning" ? "today" : "week", today, weekEnd: addDays(today, 6), siteUrl: SITE_URL, nowMs: now });
    // eslint-disable-next-line no-await-in-loop
    if (text && await sendToGroup(db, g, text, null, { now, hold: false })) sent += 1;
  }
  return sent;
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
};
