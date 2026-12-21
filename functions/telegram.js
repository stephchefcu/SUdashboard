/**
 * The Telegram bot: linking, notifications, the webhook (buttons, commands,
 * chat replies), quiet-hours delivery and the app's fire-and-forget callables.
 * Split out of index.js, which only re-exports the functions.
 */
const { givenName } = require("./names");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
// Modular import: identical in production, and (unlike admin.firestore.FieldValue)
// also defined inside the Functions emulator, so new code stays emulator-testable.
const { FieldValue } = require("firebase-admin/firestore");
const { noticeThrottle, permittedRecipients, shouldAnnounceRegistration, telegramLinkDenial, memberOwnsAccount, chatLinkConflict } = require("./guards");
const tgActions = require("./telegramActions");
const bot = require("./telegramBot");
const tgAuth = require("./telegramAuth");
const i18n = require("./i18n");
const notices = require("./notices");
const delivery = require("./delivery");
const { summarizeActivity } = require("./activity");
const chat = require("./chat");
const social = require("./social");
const morning = require("./morningBrief");
const { NON_ADMIN_RECIPIENT_CAP, SITE_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_LINK_TTL_DELIVERED_MS, TELEGRAM_LINK_TTL_SELF_MS, TELEGRAM_WEBHOOK_SECRET, allowedRecipientsFor, createTelegramLink, escapeHtml, findOwnMemberDoc, isArchivedMember, isStubMember, requireAdmin, sanitizeTgHtml, settleMsgs, tashkentToday, tgCall, tgDashboardFooter, tgSend, tgSendMsg, writeAudit } = require("./shared");
const { approveApplicant } = require("./members");
const deptGroups = require("./deptGroups");
const regionsIo = require("./regionsIo");
const groups = require("./groups");
const requests = require("./requests");
const noticeBoard = require("./noticeBoard");
const ideas = require("./ideas");

/* ============================================================================
   TELEGRAM NOTIFICATIONS (per-member direct messages)
   ----------------------------------------------------------------------------
   A member links their Telegram once (Profile → Connect Telegram), which opens
   t.me/<bot>?start=<code>; the bot's webhook stores their chat id on their
   member doc. Afterwards the app sends targeted DMs via notifyTelegram.
   ========================================================================== */

/**
 * Generate a one-time link code for the signed-in member and return the
 * deep-link payload. The member opens t.me/<bot>?start=<code>; the webhook then
 * ties their Telegram chat to their account.
 */
exports.telegramLinkCode = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "You must be signed in to link Telegram.");
  }
  const db = admin.firestore();
  // Active members only — see telegramLinkDenial (functions/guards.js).
  const own = await findOwnMemberDoc(db, request.auth.uid, request.auth.token.email);
  if (telegramLinkDenial(request.auth.token, own ? own.data() : null)) {
    throw new HttpsError("permission-denied", "Only active members can link Telegram.");
  }
  const { code } = await createTelegramLink(db, request.auth.uid, TELEGRAM_LINK_TTL_SELF_MS, own.id);
  return { code };
});

/**
 * Mint a Telegram link for ANOTHER member (admin only).
 *
 * Why this exists: self-service linking requires being signed in, so the members
 * who never sign in can never get linked — precisely the ones we need to reach.
 * That's a closed loop, and this is the way out: an admin generates the link and
 * hands it to the member through a channel they already use (the union's own
 * Telegram group), and the member taps Start. No login required.
 *
 * The link binds whoever taps it to `targetUid`'s notifications, so it must go
 * to the right person — it is not a privilege escalation (admins can already
 * read everything) but it IS a mis-delivery risk, hence the 7-day cap and
 * single use. Audited.
 */
exports.adminTelegramLinkCode = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  await requireAdmin(request, "Only administrators can generate a link for another member.");
  const { targetUid } = request.data || {};
  if (!targetUid) {
    throw new HttpsError("invalid-argument", "targetUid is required.");
  }

  const db = admin.firestore();
  const snap = await db.collection("members").doc(String(targetUid)).get();
  if (!snap.exists) {
    throw new HttpsError("not-found", "Member not found.");
  }
  const m = snap.data() || {};
  if (isArchivedMember(m)) {
    throw new HttpsError("failed-precondition", "That member is archived.");
  }

  const { url } = await createTelegramLink(db, targetUid, TELEGRAM_LINK_TTL_DELIVERED_MS);
  if (!url) {
    throw new HttpsError("failed-precondition", "The Telegram bot is not configured.");
  }
  await writeAudit(db, request, "telegram_link_generated", { uid: String(targetUid), name: m.name });
  return { url, name: m.name || "", expiresInDays: 7 };
});

/**
 * A tap on one of the bot's inline buttons ("✅ I'm going" / "🙋 Join").
 * Security model (see telegramActions.js): callback_data is untrusted; the
 * presser is identified by THEIR linked Telegram account and re-authorised
 * (active, approved, not archived), and the only possible write is adding or
 * removing themselves in one list field of a live item — what firestore.rules
 * allow the same member in the app (isSelfRsvp / isSelfJoin).
 */
/* ---------------------------------------------------------------------------
   Delivery to a member: now, or — in quiet hours (22:00–08:00 Tashkent) —
   held in tgHeld/{memberId} (server-only) and sent at 08:00 (flushHeld).
   ------------------------------------------------------------------------- */

/**
 * Send `text` to a member, or hold it overnight. `key` names what it's about
 * (a newer held message with the same key replaces the older one; `merge`
 * combines them instead); `record` is a tgMessages key to remember the sent id
 * under (approval buttons, event announcements). Returns the message id (0 if
 * unknown), "held", or null when it couldn't be sent.
 */
async function deliver(db, memberId, member, text, markup, { key = null, record = null, merge = null, hold = true, now = Date.now() } = {}) {
  const chatId = member && member.telegramChatId;
  if (!chatId) return null;
  const lang = i18n.langOf(member);
  if (hold && delivery.isQuiet(now)) {
    const ref = db.collection("tgHeld").doc(String(memberId));
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const items = (snap.exists && snap.data().items) || [];
      const prev = key && merge ? items.find((x) => x.key === key) : null;
      const item = { key, text: prev ? merge(prev.text, text) : text, markup: markup ? JSON.stringify(markup) : null, record, at: now };
      tx.set(ref, { items: delivery.holdItem(items, item) });
    });
    return "held";
  }
  const id = await tgSendMsg(chatId, text, markup, lang);
  if (id && record) await recordMsgs(db, record, [{ c: String(chatId), m: id, l: lang }]);
  return id;
}

/** 08:00: everyone's held messages — the ones with buttons as they were, the rest as one summary. */
async function flushHeld(db, now = Date.now()) {
  if (delivery.isQuiet(now)) return 0;
  const snap = await db.collection("tgHeld").get();
  let sent = 0;
  for (const d of snap.docs) {
    // Claim it first (read + delete in one transaction), so two runs never send twice.
    // eslint-disable-next-line no-await-in-loop
    const items = await db.runTransaction(async (tx) => {
      const cur = await tx.get(d.ref);
      if (!cur.exists) return null;
      tx.delete(d.ref);
      return cur.data().items || [];
    });
    if (!items || !items.length) continue;
    // A department group that asked for quiet nights: each message as it was.
    if (d.id.startsWith("group_")) {
      for (const x of items) {
        // eslint-disable-next-line no-await-in-loop
        if (await tgSendMsg(d.id.slice(6), x.text, x.markup ? JSON.parse(x.markup) : undefined) !== null) sent += 1;
      }
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const ms = await db.collection("members").doc(d.id).get();
    const member = ms.exists ? ms.data() : null;
    if (!member || !member.telegramChatId || isArchivedMember(member)) continue;
    const lang = i18n.langOf(member);
    const parsed = items.map((x) => ({ ...x, markup: x.markup ? JSON.parse(x.markup) : undefined }));
    const { single, summary } = delivery.overnight(lang, parsed, SITE_URL, member.telegramChatId);
    for (const x of single) {
      // eslint-disable-next-line no-await-in-loop
      const id = await tgSendMsg(member.telegramChatId, x.text, x.markup, lang);
      if (id !== null) sent += 1;
      // eslint-disable-next-line no-await-in-loop
      if (id && x.record) await recordMsgs(db, x.record, [{ c: String(member.telegramChatId), m: id, l: lang }]);
    }
    // eslint-disable-next-line no-await-in-loop
    if (summary && await tgSend(member.telegramChatId, summary.text, summary.markup, lang)) sent += 1;
  }
  return sent;
}

/* ---------------------------------------------------------------------------
   Messages that update themselves. Sent message ids are kept in tgMessages
   (server-only; rules deny all) under a key per thing they're about:
   approval_<col>_<id> (Approve / Deny notices), event_<id> (the announcement
   DMs + the group post), app_<uid> (new-registration notices to admins).
   ------------------------------------------------------------------------- */


async function recordMsgs(db, key, msgs, extra = {}) {
  const list = msgs.filter((m) => m && m.c && m.m);
  if (!list.length && !Object.keys(extra).length) return;
  await db.collection("tgMessages").doc(key).set({ ...(list.length ? { msgs: FieldValue.arrayUnion(...list) } : {}), ...extra, at: Date.now() }, { merge: true })
    .catch((e) => console.warn("recordMsgs:", e));
}


/** The SU group's post of an event: its button shows how many are going. */
async function refreshEventPost(db, eventId) {
  if (!tgActions.ID_RE.test(String(eventId || ""))) return;
  const [ev, rec] = await Promise.all([db.collection("events").doc(String(eventId)).get(), db.collection("tgMessages").doc(`event_${eventId}`).get()]);
  const group = rec.exists ? rec.data().group : null;
  const deptPosts = (rec.exists && rec.data().groups) || [];
  if (!ev.exists || (!group && !deptPosts.length)) return;
  const e = { id: ev.id, ...ev.data() };
  const open = tgActions.isRsvpOpen(e, tashkentToday());
  await Promise.all([...(group ? [group] : []), ...deptPosts].map((x) => tgCall("editMessageReplyMarkup", {
    chat_id: x.c, message_id: x.m, reply_markup: open ? bot.rsvpCountKeyboard(e, (e.going || []).length, x.l || "en") : { inline_keyboard: [] },
  })));
}

/** A cancelled event: every announcement of it says so, and loses its button. */
async function markEventCancelled(db, event) {
  const ref = db.collection("tgMessages").doc(`event_${event.id}`);
  const snap = await ref.get();
  if (!snap.exists) return;
  const { msgs = [], group, groups: deptPosts = [] } = snap.data();
  await Promise.all([...msgs, ...(group ? [group] : []), ...deptPosts].map((x) => {
    const { text, markup } = delivery.footerToButton(bot.eventCancelledText(event, SITE_URL, x.l || "en"), null, x.c, SITE_URL, x.l || "en");
    return tgCall("editMessageText", {
      chat_id: x.c, message_id: x.m, text: sanitizeTgHtml(text), parse_mode: "HTML", disable_web_page_preview: true, reply_markup: markup,
    });
  }));
  await ref.delete().catch(() => {});
}

/**
 * The member behind a Telegram user id (their linked chat id — never anything
 * from the message payload), with their Auth record and whether they may act
 * at all (tgActions.memberDenialReason: same bar as the rules' isApproved()).
 */
async function linkedMember(db, telegramUserId) {
  if (!telegramUserId) return { member: null, userRecord: null, isAdmin: false, refusal: "not-linked" };
  const found = await db.collection("members").where("telegramChatId", "==", String(telegramUserId)).get();
  const snap = found.docs.find((d) => !isArchivedMember(d.data())) || found.docs[0] || null;
  let member = snap ? { id: snap.id, ...snap.data() } : null;
  let userRecord = null;
  if (member) {
    // The account is checked against the doc, not read off it: a doc's `uid`
    // field is data (guards.memberOwnsAccount). From here on member.uid is the
    // VERIFIED account, so every caller (Mini App sign-in, approvals, heads,
    // requests) acts as that account and no other.
    const account = String(member.uid || member.id);
    userRecord = await admin.auth().getUser(account).catch(() => null);
    if (userRecord && account !== member.id) {
      const own = await findOwnMemberDoc(db, userRecord.uid, userRecord.email).catch(() => null);
      if (!memberOwnsAccount(member.id, userRecord.uid, own && own.id)) {
        console.warn(`linkedMember: member ${member.id} names account ${account}, which isn't theirs — refused`);
        userRecord = null;
      }
    }
    if (userRecord) member = { ...member, uid: userRecord.uid };
  }
  const claims = (userRecord && userRecord.customClaims) || {};
  return { member, userRecord, isAdmin: claims.admin === true, refusal: tgActions.memberDenialReason(member, userRecord) };
}

/** A dashboard route for one item (server twin of itemRoute in src/utils/telegramMessage.js). */
const itemRoute = (col, id) => (col === "projects" ? `/app/projects/${encodeURIComponent(id)}` : `/app/${col}?open=${encodeURIComponent(id)}`);

/** Swap a message's buttons for one link button (or none), so a decided button can't be re-tapped. */
function settleButtons(cq, text, route, lang = "en") {
  if (!cq.message || !cq.message.chat) return null;
  const chatId = cq.message.chat.id;
  return tgCall("editMessageReplyMarkup", {
    chat_id: chatId, message_id: cq.message.message_id,
    reply_markup: { inline_keyboard: text ? [[{ ...delivery.openButton(lang, SITE_URL, route, chatId), text }]] : [] },
  });
}

/** Remove just the tapped button from its message (a brief has several). */
function dropPressedButton(cq) {
  const msg = cq.message;
  if (!msg || !msg.chat) return null;
  const rows = ((msg.reply_markup && msg.reply_markup.inline_keyboard) || [])
    .map((row) => row.filter((b) => b.callback_data !== cq.data)).filter((row) => row.length);
  return tgCall("editMessageReplyMarkup", { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: rows } });
}

/** The language to answer in: a linked member's choice, else (not linked) their Telegram app's. */
const replyLang = (member, from) => (member ? i18n.langOf(member) : i18n.langFromCode(from && from.language_code));

async function handleTelegramPress(db, cq) {
  const answer = (text) => tgCall("answerCallbackQuery", { callback_query_id: cq.id, text });
  const parsed = tgActions.parseCallbackData(cq.data) || bot.parseBotCallback(cq.data) || groups.parseGroupCallback(cq.data) || requests.parseRequestCallback(cq.data)
    || groups.parseTaskPick(cq.data);
  if (!parsed) return answer(i18n.t(replyLang(null, cq.from), "r.unsupported"));
  const fromId = cq.from && cq.from.id;
  if (!fromId) return answer(tgActions.refusalReply("not-linked", replyLang(null, cq.from)));

  const ctx = await linkedMember(db, fromId);
  if (ctx.refusal) return answer(tgActions.refusalReply(ctx.refusal, replyLang(ctx.member, cq.from)));
  const member = ctx.member;
  const lang = i18n.langOf(member);

  if (parsed.action === "group") return deptGroups.handlePress(db, cq, parsed, ctx, answer);
  if (parsed.action === "taskPick") return deptGroups.handleTaskPick(db, cq, parsed, ctx, answer);
  // Required here, not at the top: requestsIo requires this module (for deliver).
  if (parsed.action === "request") return require("./requestsIo").handlePress(db, cq, parsed, ctx, answer);
  if (parsed.action === "done") return handleTaskDonePress(db, cq, parsed, member, answer);
  if (parsed.action === "actionDone") return handleActionDonePress(db, cq, parsed, member, answer);
  if (parsed.action === "approve") return handleApprovalPress(db, cq, parsed, ctx, answer);
  if (parsed.action === "checkIn") return handleCheckInPress(db, cq, parsed, member, answer);
  if (parsed.action === "thanksPick") return handleThanksPick(db, cq, parsed, member, answer);
  if (parsed.action === "setting") return handleSettingPress(db, cq, parsed, member, answer);
  if (parsed.action === "language") return handleLanguagePress(db, cq, parsed, member, answer);
  if (parsed.action === "snooze") return handleSnoozePress(db, cq, parsed, member, answer);
  if (parsed.action === "cantCome") return handleCantComePress(db, cq, parsed, member, answer);
  if (parsed.action === "application") return handleApplicationPress(db, cq, parsed, ctx, answer);
  if (parsed.action === "tipsOff") {
    await require("./memberCare").stopWelcomeTips(db, member.id);
    await answer(i18n.t(lang, "r.tipsOff"));
    return dropPressedButton(cq);
  }
  if (parsed.action === "briefOff") {
    await db.collection("members").doc(member.id).update({ morningBrief: false });
    await answer(i18n.t(lang, "r.briefOff"));
    return dropPressedButton(cq);
  }

  const ref = db.collection(parsed.action === "rsvp" ? "events" : "projects").doc(parsed.id);
  // Decide and write in one transaction, so a toggle reads the current list.
  const { decision, item } = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const it = snap.exists ? { id: snap.id, ...snap.data() } : null;
    const d = tgActions.decidePress({ action: parsed.action, item: it, memberId: member.id, todayStr: tashkentToday(), lang });
    if (d.change) {
      tx.update(ref, { [d.change.field]: d.change.op === "add" ? FieldValue.arrayUnion(member.id) : FieldValue.arrayRemove(member.id) });
    }
    return { decision: d, item: it };
  });
  await answer(decision.reply);
  if (parsed.action === "rsvp" && decision.change) await refreshEventPost(db, parsed.id).catch(() => {});

  // Joining from Telegram tells the project's people, as joining in the app does.
  if (parsed.action === "join" && decision.change) {
    const ids = new Set([...(item.assignedMembers || []), item.createdBy, item.proposedBy].filter(Boolean));
    ids.delete(member.id);
    const text = (l) => i18n.t(l, "n.joined", { name: escapeHtml(member.name || "A member"), title: escapeHtml(item.title || "a project") })
      + tgDashboardFooter(`/app/projects/${encodeURIComponent(parsed.id)}`);
    await Promise.all([...ids].map(async (id) => {
      const ms = await db.collection("members").doc(String(id)).get();
      if (ms.exists && !isArchivedMember(ms.data()) && ms.data().telegramChatId) await deliver(db, String(id), ms.data(), text(i18n.langOf(ms.data())), null, { key: `join_${parsed.id}_${member.id}` });
    }));
  }
}

/**
 * "✔️ Done" on a task reminder. Marks the task done and — unless an admin has
 * pinned the project's progress manually — recomputes the project's progress
 * from its tasks with the same formula ProjectDetail uses, all in one
 * transaction. The presser (already re-authorised by handleTelegramPress) must
 * be the task's assignee or one of the project's people (decideTaskDone).
 * On success the button is removed from the message, so it can't be re-tapped.
 */
async function handleTaskDonePress(db, cq, parsed, member, answer) {
  const projectRef = db.collection("projects").doc(parsed.projectId);
  const taskRef = projectRef.collection("tasks").doc(parsed.taskId);
  const decision = await db.runTransaction(async (tx) => {
    const [pSnap, tSnap, allSnap] = await Promise.all([tx.get(projectRef), tx.get(taskRef), tx.get(projectRef.collection("tasks"))]);
    const project = pSnap.exists ? { id: pSnap.id, ...pSnap.data() } : null;
    const task = tSnap.exists ? { id: tSnap.id, ...tSnap.data() } : null;
    const d = tgActions.decideTaskDone({ task, project, memberId: member.id, lang: i18n.langOf(member) });
    if (!d.done) return d;
    tx.update(taskRef, { status: "done", doneAt: new Date().toISOString() });
    if (!project.progressManual) {
      const tasks = allSnap.docs.map((t) => (t.id === task.id ? { ...t.data(), status: "done" } : t.data()));
      const progress = tgActions.progressFromTasks(tasks);
      if (progress !== null && progress !== project.progress) tx.update(projectRef, { progress });
    }
    return d;
  });
  await answer(decision.reply);
  if (decision.done) await dropPressedButton(cq);
}

/**
 * Member activity for admins (Analytics → Member activity): who actually uses
 * the dashboard, who never came back after signing up, who has Telegram linked.
 * "Last active" is Auth's lastRefreshTime, which only the Admin SDK can read —
 * hence a callable. Read-only; returns names, departments, dates and a linked
 * flag — no emails or phone numbers. Same summary as scripts/activityReport.js.
 */
/** "✔️ Done" on a meeting action item reminder (callback "a:<actionId>"). */
async function handleActionDonePress(db, cq, parsed, member, answer) {
  const ref = db.collection("actions").doc(parsed.id);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const action = snap.exists ? snap.data() : null;
    const mSnap = action && action.meetingId ? await tx.get(db.collection("meetings").doc(String(action.meetingId))) : null;
    const decision = tgActions.decideActionDone({ action, meeting: mSnap && mSnap.exists ? mSnap.data() : null, memberId: member.id, lang: i18n.langOf(member) });
    if (decision.done) tx.update(ref, { done: true, doneAt: new Date().toISOString() });
    return decision;
  });
  await answer(result.reply);
  if (result.done) await dropPressedButton(cq);
}

/* ---------------------------------------------------------------------------
   Two-way bot (functions/telegramBot.js holds the decisions)
   ------------------------------------------------------------------------- */

/** 🔔 / 🔕 in /settings: flip one of the member's notification settings. */
async function handleSettingPress(db, cq, parsed, member, answer) {
  const patch = bot.toggleSetting(member, parsed.key);
  await db.collection("members").doc(member.id).update(patch);
  const next = parsed.key === "morning"
    ? { ...member, morningBrief: patch.morningBrief }
    : { ...member, notify: { ...(member.notify || {}), [parsed.key]: patch[`notify.${parsed.key}`] } };
  await answer(i18n.t(i18n.langOf(member), bot.wants(next, parsed.key) ? "rep.on" : "rep.off"));
  if (cq.message && cq.message.chat) {
    await tgCall("editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: bot.settingsKeyboard(next) });
  }
}

/** 🌐 English / O‘zbekcha / Русский in /settings: the language of everything the bot sends this member. */
async function handleLanguagePress(db, cq, parsed, member, answer) {
  await db.collection("members").doc(member.id).update({ lang: parsed.lang });
  const next = { ...member, lang: parsed.lang };
  await answer(i18n.LANG_NAME[parsed.lang]);
  if (cq.message && cq.message.chat) {
    await tgCall("editMessageText", {
      chat_id: cq.message.chat.id, message_id: cq.message.message_id, text: bot.settingsText(next),
      parse_mode: "HTML", reply_markup: bot.settingsKeyboard(next),
    });
  }
}

/**
 * ⏰ Remind me tomorrow on a task or action-item reminder. Only for the
 * presser's own open item; one pending snooze per person and item
 * (tgSnoozes/{memberId}_{t|a}_{id}, server-only). sendSnoozed re-sends it.
 */
async function handleSnoozePress(db, cq, parsed, member, answer) {
  const lang = i18n.langOf(member);
  const mine = (v) => v != null && [member.id, member.uid].filter(Boolean).includes(String(v));
  let ok = false;
  if (parsed.kind === "task") {
    const ts = await db.collection("projects").doc(parsed.projectId).collection("tasks").doc(parsed.id).get();
    const task = ts.exists ? ts.data() : null;
    ok = !!task && mine(task.assignedTo) && String(task.status || "").toLowerCase() !== "done";
  } else {
    const as = await db.collection("actions").doc(parsed.id).get();
    const action = as.exists ? as.data() : null;
    ok = !!action && mine(action.assignee) && !action.done;
  }
  if (!ok) return answer(i18n.t(lang, "rep.gone"));
  await db.collection("tgSnoozes").doc(`${member.id}_${parsed.kind === "task" ? "t" : "a"}_${parsed.id}`).set({
    memberId: member.id, kind: parsed.kind, projectId: parsed.projectId || null, id: parsed.id, dueAt: Date.now() + 24 * 3600e3,
  });
  await answer(i18n.t(lang, "rep.snoozed"));
  return dropPressedButton(cq);
}

/** 🙅 Can't come on a meeting reminder: tells the organiser, once per person and meeting. */
async function handleCantComePress(db, cq, parsed, member, answer) {
  const lang = i18n.langOf(member);
  const ms = await db.collection("meetings").doc(parsed.id).get();
  const meeting = ms.exists ? { id: ms.id, ...ms.data() } : null;
  const ids = [member.id, member.uid].filter(Boolean);
  const d = bot.decideCantCome({ meeting, memberId: ids.find((x) => meeting && (meeting.attendees || []).includes(x)) || member.id, nowMs: Date.now() });
  if (!d.ok) return answer(i18n.t(lang, d.reply));
  try {
    await db.collection("botState").doc(`cantcome-${parsed.id}-${member.id}`).create({ at: new Date().toISOString() });
  } catch (err) {
    if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) { await answer(i18n.t(lang, "rep.alreadyTold")); return dropPressedButton(cq); }
    throw err;
  }
  const os = await db.collection("members").doc(String(meeting.organizer)).get();
  const org = os.exists ? os.data() : null;
  if (org && !isArchivedMember(org)) {
    await deliver(db, os.id, org, bot.cantComeNote(i18n.langOf(org), member.name, meeting, SITE_URL), null, { key: `cantcome_${parsed.id}_${member.id}` });
  }
  await answer(i18n.t(lang, "rep.toldOrganiser"));
  return dropPressedButton(cq);
}

/**
 * ✅ Approve / ❌ Reject on a new-registration notice. Admins only, by CLAIM
 * (linkedMember re-reads the Auth account, like requireAdmin), and in two taps:
 * A/B ask, C/D do it, E goes back. Approving from here always makes a Member;
 * the Admin role stays the owner's call on the website.
 */
async function handleApplicationPress(db, cq, parsed, ctx, answer) {
  const { member, isAdmin } = ctx;
  if (!isAdmin) return answer("Only admins can decide applications.");
  const uid = parsed.id;
  const edit = (markup) => (cq.message && cq.message.chat
    ? tgCall("editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: markup }) : null);
  if (parsed.step === "A" || parsed.step === "B") { await answer("Are you sure?"); return edit(bot.applicationConfirm(uid, parsed.step === "A")); }
  if (parsed.step === "E") { await answer("OK"); return edit(bot.applicationButtons(uid)); }

  const appRef = db.collection("applications").doc(uid);
  const appSnap = await appRef.get();
  const app = appSnap.exists ? appSnap.data() : null;
  if (!app || (app.status && app.status !== "pending")) {
    await answer("Already decided.");
    return settleMsgs(db, `app_${uid}`, "Already decided · Open", "/app/applications");
  }
  const actor = { auth: { uid: String(member.uid || member.id), token: { email: member.email || null } } };
  const who = member.name || "an admin";
  if (parsed.step === "D") {
    await appRef.set({ status: "rejected", rejectionReason: "" }, { merge: true });
    await writeAudit(db, actor, "application_rejected", { uid, name: app.name || null, details: "from Telegram" });
    await answer("❌ Rejected.");
    return settleMsgs(db, `app_${uid}`, `❌ Rejected by ${who} · Open`, "/app/applications");
  }
  // C: approve as a Member, with the application's own details.
  const user = await admin.auth().getUser(uid).catch(() => null);
  if (!user) return answer("This sign-up no longer has an account.");
  const [depts, members] = await Promise.all([db.collection("departments").get(), db.collection("members").get()]);
  const deptNames = depts.docs.map((d) => d.data().name).filter(Boolean);
  const activeIds = members.docs.filter((d) => !isArchivedMember(d.data()) && !isStubMember(d.data())).map((d) => d.id);
  await approveApplicant(db, uid, bot.memberDataFromApplication(app, deptNames, activeIds), actor);
  await answer("✅ Approved.");
  return settleMsgs(db, `app_${uid}`, `✅ Approved by ${who} · Open`, "/app/applications");
}

/** Send to every linked, active admin (display mirror isAdmin, as notifyTelegram's 'admins'). */
async function tgToAdmins(db, text, skipId) {
  const snap = await db.collection("members").where("isAdmin", "==", true).get();
  let sent = 0;
  await Promise.all(snap.docs.map(async (d) => {
    const m = d.data() || {};
    if (d.id === skipId || isArchivedMember(m) || isStubMember(m) || !m.telegramChatId) return;
    if (await tgSend(m.telegramChatId, text)) sent += 1;
  }));
  return sent;
}

/**
 * ✅ Approve / ❌ Deny on a proposal notice. The presser (already an active
 * member) must be an admin by CLAIM, or the manager the proposal was routed to
 * (bot.decideApproval). Then the same follow-ups as approving in the app: a new
 * event's all-members announcement, an announcement's group post, and a note
 * to the proposer.
 */
async function handleApprovalPress(db, cq, parsed, ctx, answer) {
  const { member, isAdmin } = ctx;
  const ref = db.collection(parsed.col).doc(parsed.id);
  const { decision, item } = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const it = snap.exists ? { id: snap.id, ...snap.data() } : null;
    const d = bot.decideApproval({ col: parsed.col, item: it, approve: parsed.approve, memberId: member.id, isAdmin, lang: i18n.langOf(member) });
    if (d.status) tx.update(ref, { status: d.status });
    return { decision: d, item: it };
  });
  await answer(decision.reply);
  const route = itemRoute(parsed.col, parsed.id);
  const myLang = i18n.langOf(member);
  if (!decision.status) {
    if (item && String(item.status || "").toLowerCase() !== "proposed") await settleButtons(cq, i18n.t(myLang, "set.alreadyDecided"), route, myLang);
    return;
  }
  await settleButtons(cq, i18n.t(myLang, parsed.approve ? "set.approved" : "set.declined"), route, myLang);
  // Everyone else who got this proposal with buttons sees the decision too.
  const by = givenName(member.name, "—");
  await settleMsgs(db, `approval_${parsed.col}_${parsed.id}`, (l) => i18n.t(l, parsed.approve ? "set.approvedBy" : "set.declinedBy", { name: by }), route).catch(() => {});
  if (parsed.approve && parsed.col === "events") await announceEventOnce(db, parsed.id, member.id, isAdmin).catch((e) => console.warn("announce:", e));
  if (parsed.approve && parsed.col === "announcements") await postAnnouncementToGroupOnce(db, parsed.id, member.id, isAdmin).catch((e) => console.warn("group post:", e));
  if (parsed.approve && parsed.col !== "events") await deptGroups.postByIdOnce(db, parsed.col, parsed.id).catch((e) => console.warn("dept groups:", e));
  if (item.proposedBy && item.proposedBy !== member.id) {
    const ps = await db.collection("members").doc(String(item.proposedBy)).get();
    const p = ps.exists ? ps.data() : null;
    if (p && !isArchivedMember(p) && p.telegramChatId) {
      await deliver(db, String(item.proposedBy), p, bot.approvalResultText({ col: parsed.col, item, approved: parsed.approve, deciderName: member.name, siteUrl: SITE_URL, route, lang: i18n.langOf(p) }), null, { key: `${parsed.col}_${parsed.id}:decided` });
    }
  }
}

/** ✅ I'm here — adds the presser to the meeting's `present` list (bot.decideCheckIn). */
async function handleCheckInPress(db, cq, parsed, member, answer) {
  const ref = db.collection("meetings").doc(parsed.id);
  const decision = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const meeting = snap.exists ? { id: snap.id, ...snap.data() } : null;
    const d = bot.decideCheckIn({ meeting, memberId: member.id, nowMs: Date.now(), lang: i18n.langOf(member) });
    if (d.add) tx.update(ref, { present: FieldValue.arrayUnion(member.id) });
    return d;
  });
  await answer(decision.reply);
  if (decision.add) await settleButtons(cq, i18n.t(i18n.langOf(member), "set.checkedIn"), itemRoute("meetings", parsed.id), i18n.langOf(member));
}

/** Thank `to` from `from` (a general, once-a-day thanks — the app's kudos id). Returns the reply text. */
async function createThanks(db, from, to, message) {
  const k = bot.thanksKudos(from, to, message, new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10).replace(/-/g, ""));
  try {
    // create(): the id is the dedupe, exactly like the rules' create-only kudos.
    await db.collection("kudos").doc(k.id).create({ ...k.data, createdAt: FieldValue.serverTimestamp(), processedAt: FieldValue.serverTimestamp() });
  } catch (err) {
    if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) return i18n.t(i18n.langOf(from), "r.thanksDup", { name: escapeHtml(to.name || "them") });
    throw err;
  }
  if (to.telegramChatId && !isArchivedMember(to) && bot.wants(to, "social")) {
    await deliver(db, to.id, to, social.kudosText(k.data, i18n.langOf(to)) + tgDashboardFooter("/app/profile"), null, { key: `kudos_${k.id}` });
  }
  return i18n.t(i18n.langOf(from), "r.thanksSent", { name: escapeHtml(to.name || "your teammate") });
}

/** "Which Ali?" — a button from /thanks with several matches. */
async function handleThanksPick(db, cq, parsed, member, answer) {
  const pendingRef = db.collection("botState").doc(`thanks-${member.id}`);
  const pending = (await pendingRef.get()).data();
  if (!pending || Date.now() - (pending.at || 0) > 10 * 60e3 || !(pending.candidates || []).includes(parsed.id)) {
    return answer(i18n.t(i18n.langOf(member), "r.pickExpired"));
  }
  const toSnap = await db.collection("members").doc(parsed.id).get();
  const to = toSnap.exists ? { id: toSnap.id, ...toSnap.data() } : null;
  if (!to || isArchivedMember(to) || to.id === member.id) return answer(i18n.t(i18n.langOf(member), "r.notOnTeam"));
  await pendingRef.delete().catch(() => {});
  const text = await createThanks(db, member, to, pending.message);
  await answer(text.replace(/<[^>]+>/g, ""));
  await settleButtons(cq, null);
}

async function handleIdea(db, member, args, reply) {
  const lang = i18n.langOf(member);
  if (!args) return reply(i18n.t(lang, "r.ideaHow"));
  // Every idea pings the admins, so at most one a minute per member.
  const rateRef = db.collection("botState").doc(`idea-${member.id}`);
  const last = ((await rateRef.get()).data() || {}).at || 0;
  if (Date.now() - last < 60e3) return reply(i18n.t(lang, "r.ideaWait"));
  await rateRef.set({ at: Date.now() });
  const s = bot.ideaSuggestion(member, args, Date.now());
  await db.collection("suggestions").doc(s.id).set(s);
  await tgToAdmins(db, `💡 <b>New suggestion:</b> ${escapeHtml(s.title)}\n“${escapeHtml(s.message.slice(0, 300))}”\n✍️ ${escapeHtml(member.name || "A member")} (via Telegram)`
    + tgDashboardFooter("/app/suggestions"), member.id);
  return reply(i18n.t(lang, "r.ideaSent"));
}

async function handleThanks(db, member, args, reply) {
  const lang = i18n.langOf(member);
  if (!args) return reply(i18n.t(lang, "r.thanksHow"));
  const all = (await db.collection("members").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const { candidates, message } = bot.findThanksTarget(all, args, member.id);
  if (!candidates.length) return reply(i18n.t(lang, "r.thanksNotFound"));
  if (candidates.length === 1) return reply(await createThanks(db, member, candidates[0], message));
  await db.collection("botState").doc(`thanks-${member.id}`).set({ message, candidates: candidates.map((c) => c.id), at: Date.now() });
  return reply(i18n.t(lang, "r.thanksWhich"), tgActions.keyboard(bot.thanksPickButtons(candidates)));
}

/** A reply to one of the bot's chat notifications → a message in that chat. */
async function handleChatReply(db, msg, ctx, reply) {
  const lang = i18n.langOf(ctx.member);
  const mapSnap = await db.collection("tgReplies").doc(`${msg.chat.id}_${msg.reply_to_message.message_id}`).get();
  if (!mapSnap.exists) return reply(bot.chatReplyRefusal("unknown", lang));
  const entry = mapSnap.data();
  const itemSnap = chat.CHAT_KINDS.has(entry.kind) && tgActions.ID_RE.test(String(entry.id || ""))
    ? await db.collection(entry.kind).doc(String(entry.id)).get() : null;
  const item = itemSnap && itemSnap.exists ? itemSnap.data() : null;
  const denial = bot.chatReplyDenial({ mapEntry: entry, kind: entry.kind, item, member: ctx.member, isAdmin: ctx.isAdmin, now: Date.now() });
  if (denial) return reply(bot.chatReplyRefusal(denial, lang));
  const text = String(msg.text || "").trim();
  if (!text) return reply(i18n.t(lang, "r.chatTextOnly"));
  const msgRef = db.collection(entry.kind).doc(String(entry.id)).collection("messages").doc();
  await msgRef.set({ ...bot.chatReplyMessage(ctx.member, text), createdAt: FieldValue.serverTimestamp() });
  await notifyChatMessage(db, entry.kind, String(entry.id), msgRef.id, ctx.member.id).catch((e) => console.warn("chat notify:", e));
  return reply(i18n.t(lang, "r.chatSent", { title: escapeHtml(item.title || item.name || "the chat") }),
    { inline_keyboard: [[{ text: i18n.t(lang, "btn.openChat"), url: `${SITE_URL}${chat.chatRoute(entry.kind, entry.id)}` }]] });
}

// setMyCommands once per bot-command version (the "/" menu in Telegram).
const BOT_COMMANDS_VERSION = 6;
let botCommandsChecked = false;
async function ensureBotCommands(db) {
  if (botCommandsChecked) return;
  botCommandsChecked = true;
  const ref = db.collection("botState").doc("botCommands");
  if (((await ref.get()).data() || {}).version === BOT_COMMANDS_VERSION) return;
  const ok = await tgCall("setMyCommands", { commands: bot.BOT_COMMANDS })
    && await tgCall("setMyCommands", { commands: bot.GROUP_COMMANDS, scope: { type: "all_group_chats" } });
  // The button left of the message box opens the dashboard as a Mini App.
  const menu = await tgCall("setChatMenuButton", { menu_button: { type: "web_app", text: "Dashboard", web_app: { url: `${SITE_URL}/tg` } } });
  if (ok && menu) await ref.set({ version: BOT_COMMANDS_VERSION });
}

/** The user guide as a document (Telegram fetches it from the website), or its link. */
async function sendGuide(chatId, lang = "en") {
  const url = `${SITE_URL}${bot.GUIDE_PATH}`;
  const ok = await tgCall("sendDocument", { chat_id: chatId, document: url, caption: i18n.t(lang, "r.guide") });
  if (!ok) await tgSend(chatId, `📘 <b>SU Dashboard Guide</b>\n${url}`);
}

/** Everything a member sends the bot privately, other than /start and /stop. */
async function handlePrivateMessage(db, msg) {
  await ensureBotCommands(db).catch(() => {});
  const cmd = bot.parseCommand(msg.text);
  // Who's asking decides the language — /help and /guide answer anyone, linked or not.
  const ctx = await linkedMember(db, (msg.from && msg.from.id) || msg.chat.id);
  const lang = replyLang(ctx.refusal ? null : ctx.member, msg.from);
  const reply = (t, markup) => tgSend(msg.chat.id, t, markup, lang);
  if (cmd && cmd.cmd === "help") return reply(bot.helpText(lang), { inline_keyboard: [[bot.dashboardButton(SITE_URL, "/app", lang)]] });
  // The guide is the public PDF the website serves: anyone may ask for it.
  if (cmd && cmd.cmd === "guide") return sendGuide(msg.chat.id, lang);
  const replyTo = msg.reply_to_message && msg.reply_to_message.message_id;
  if (!cmd && !replyTo) return reply(i18n.t(lang, "r.hint"));
  if (ctx.refusal) return reply(tgActions.refusalReply(ctx.refusal, lang));
  const replyL = reply;
  if (cmd && cmd.cmd === "idea") return handleIdea(db, ctx.member, cmd.args, reply);
  if (cmd && cmd.cmd === "thanks") return handleThanks(db, ctx.member, cmd.args, reply);
  if (cmd && cmd.cmd === "today") {
    const today = tashkentToday();
    const brief = morning.briefFor(ctx.member, await morning.loadToday(db, today), today, SITE_URL, { onDemand: true });
    return brief ? replyL(brief.text, brief.markup) : replyL(morning.nothingToday(ctx.member));
  }
  if (cmd && cmd.cmd === "settings") return replyL(bot.settingsText(ctx.member), bot.settingsKeyboard(ctx.member));
  if (cmd && cmd.cmd === "morning") {
    const on = !/^(off|stop|no)$/i.test(cmd.args);
    await db.collection("members").doc(ctx.member.id).update({ morningBrief: on });
    return reply(i18n.t(lang, on ? "r.morningOn" : "r.morningOff"));
  }
  if (cmd) return reply(bot.helpText(lang));
  return handleChatReply(db, msg, ctx, reply);
}

/**
 * In a group: commands only — the bot never reads the chat. /linkgroup and
 * /unlinkgroup (admins: the main SU group), /setup /settings /unlink (a
 * department head or an admin: a department group, deptGroups.js) and
 * /today /week /tasks (anyone there, once the group is set up) and /task
 * (a linked member: the replied-to message becomes a task on a project of theirs).
 */
async function handleGroupMessage(db, msg) {
  // A region's community group: counted (numbers only), never answered.
  if (await regionsIo.onGroupMessage(db, msg)) return;
  if (msg.migrate_to_chat_id) {
    await deptGroups.migrate(db, msg.chat.id, msg.migrate_to_chat_id);
    return;
  }
  const cmd = bot.parseCommand(msg.text);
  if (!cmd) return;
  if (["setup", "settings", "unlink", "today", "week", "tasks", "task"].includes(cmd.cmd)) {
    await deptGroups.handleGroupCommand(db, msg, cmd, () => linkedMember(db, msg.from && msg.from.id));
    return;
  }
  if (!["linkgroup", "unlinkgroup"].includes(cmd.cmd)) return;
  const ctx = await linkedMember(db, msg.from && msg.from.id);
  if (ctx.refusal || !ctx.isAdmin) {
    await tgSend(msg.chat.id, "Only a dashboard admin who has connected their Telegram can do this.");
    return;
  }
  const settingsRef = db.collection("settings").doc("telegramGroup");
  if (cmd.cmd === "unlinkgroup") {
    await settingsRef.set({ linked: false }, { merge: true });
    await tgSend(msg.chat.id, "🔕 OK — I'll stop posting here.");
    return;
  }
  await db.collection("botState").doc("telegramGroup").set({
    chatId: String(msg.chat.id), title: String(msg.chat.title || "").slice(0, 120), linkedBy: ctx.member.id, at: new Date().toISOString(),
  });
  await settingsRef.set({ linked: true, linkedAt: new Date().toISOString() }, { merge: true });
  // A department group made the main SU group stops being a department group.
  await deptGroups.saveGroup(db, msg.chat.id, { title: msg.chat.title || "", kind: "su", deptId: null, department: null, status: "active", setupBy: ctx.member.id, setupByName: ctx.member.name || "" });
  await tgSend(msg.chat.id, "✅ Linked! New events and announcements from the Student Union dashboard will be posted here. Admins can change this in the dashboard → Settings → Telegram group.");
}

/** The linked SU group's chat id, if that kind of post is switched on. */
async function groupTargetFor(db, kind) {
  const [s, st] = await Promise.all([db.collection("settings").doc("telegramGroup").get(), db.collection("botState").doc("telegramGroup").get()]);
  return bot.groupTarget(s.data(), st.data(), kind);
}

/**
 * A dashboard notice on Telegram, once (notices/{id}.telegramSentAt, stamped in a
 * transaction): to every active, linked member who keeps "Notices from admins" on
 * (members.notify.announcements), the SU group (postAnnouncements) and the
 * department groups that post notices. Only when ticked and live — a scheduled one
 * goes out when it starts (meetingCheckIns, every 15 min). The text is built from
 * the stored notice. Returns the number of chats, or null when not sent.
 */
async function sendNoticeOnce(db, id, now = Date.now()) {
  if (!tgActions.ID_RE.test(String(id || ""))) return null;
  const ref = db.collection("notices").doc(String(id));
  const notice = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const n = { id: snap.id, ...snap.data() };
    if (!noticeBoard.shouldSendNotice(n, now)) return null;
    tx.update(ref, { telegramSentAt: new Date(now).toISOString(), telegramPending: false });
    return n;
  });
  if (!notice) return null;
  const members = await db.collection("members").get();
  let sent = 0;
  await Promise.all(members.docs.map(async (d) => {
    const m = d.data() || {};
    if (isArchivedMember(m) || isStubMember(m) || !m.telegramChatId || !bot.wants(m, "announcements")) return;
    const lang = i18n.langOf(m);
    const id2 = await deliver(db, d.id, m, noticeBoard.noticeText(notice, SITE_URL, i18n.t(lang, "notice.from")), null, { key: `notice_${notice.id}` });
    if (id2 !== null) sent += 1;
  }));
  const target = await groupTargetFor(db, "postAnnouncements");
  if (target && await tgSend(target, noticeBoard.noticeText(notice, SITE_URL, i18n.t("en", "notice.from")))) sent += 1;
  const posts = await deptGroups.postItemOnce(db, "notices", notice).catch((e) => { console.warn("dept groups:", e); return []; });
  sent += posts.length;
  console.log(`sendNoticeOnce: "${notice.title}" sent to ${sent} chat(s).`);
  return sent;
}

/** Notices ticked for Telegram that haven't gone out yet and have started (the 15-minute job). */
async function sendDueNotices(db, now = Date.now()) {
  const snap = await db.collection("notices").where("telegramPending", "==", true).get();
  let sent = 0;
  for (const d of snap.docs) {
    if (!noticeBoard.shouldSendNotice({ id: d.id, ...d.data() }, now)) continue;
    // eslint-disable-next-line no-await-in-loop
    sent += (await sendNoticeOnce(db, d.id, now).catch((e) => { console.warn("notice:", e); return 0; })) || 0;
  }
  return sent;
}

/**
 * The app calls this right after an admin saves a notice with "Also send on
 * Telegram": sends it now if it has started (else the 15-minute job will). Admin
 * only, re-checked (requireAdmin); the rest is decided from the stored notice.
 */
exports.noticeSent = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  await requireAdmin(request);
  const id = String((request.data && request.data.id) || "");
  if (!tgActions.ID_RE.test(id)) throw new HttpsError("invalid-argument", "bad id");
  const sent = await sendNoticeOnce(admin.firestore(), id);
  return { sent: sent || 0, queued: sent === null };
});

/**
 * An admin answered a suggestion (status, reply, what it led to) in the app.
 * Admin only, re-checked (requireAdmin). From the stored suggestion: the author
 * gets a private Telegram note in their language (once per answer, authorToldAt),
 * and when it's done, a thank-you (kudos) on their profile — once (thankedAt),
 * naming only what it led to, never the idea itself.
 */
exports.suggestionAnswered = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  await requireAdmin(request);
  const id = String((request.data && request.data.id) || "");
  if (!tgActions.ID_RE.test(id)) throw new HttpsError("invalid-argument", "bad id");
  const db = admin.firestore();
  const uid = request.auth.uid;
  const ref = db.collection("suggestions").doc(id);
  const now = Date.now();
  const res = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const s = { id: snap.id, ...snap.data() };
    const tell = ideas.needsTelling(s);
    const thank = ideas.thanksDue(s) && !!s.author && String(s.author) !== uid;
    if (!tell && !thank) return null;
    tx.update(ref, { ...(tell ? { authorToldAt: new Date(now).toISOString() } : {}), ...(thank ? { thankedAt: new Date(now).toISOString() } : {}) });
    return { s, tell, thank };
  });
  if (!res) return { told: false, thanked: false };
  const { s, tell, thank } = res;
  const authorSnap = s.author ? await db.collection("members").doc(String(s.author)).get() : null;
  const author = authorSnap && authorSnap.exists ? authorSnap.data() : null;
  if (!author || isArchivedMember(author)) return { told: false, thanked: false };
  let thanked = false;
  if (thank) {
    const fromDoc = await db.collection("members").doc(uid).get();
    const k = ideas.ideaKudos(s, uid, fromDoc.exists ? fromDoc.data().name : "", now);
    thanked = await db.collection("kudos").doc(k.id).create(k.data).then(() => true, () => false);
  }
  let told = false;
  if (tell && author.telegramChatId) {
    const lang = i18n.langOf(author);
    told = (await deliver(db, String(s.author), author, ideas.answerText(s, lang, { thanked }) + tgDashboardFooter(`/app/suggestions?open=${encodeURIComponent(s.id)}`), null, { key: `idea_${s.id}` })) !== null;
  }
  return { told, thanked };
});

/** A published announcement in the group, once (botState marker), by its author or an admin. */
async function postAnnouncementToGroupOnce(db, id, callerUid, isAdmin) {
  if (!tgActions.ID_RE.test(String(id || ""))) return false;
  const snap = await db.collection("announcements").doc(String(id)).get();
  const a = snap.exists ? { id: snap.id, ...snap.data() } : null;
  if (!bot.mayPostAnnouncement(a, callerUid, isAdmin)) return false;
  const target = await groupTargetFor(db, "postAnnouncements");
  if (!target) return false;
  try {
    await db.collection("botState").doc(`group-announcement-${id}`).create({ at: new Date().toISOString() });
  } catch {
    return false; // already posted
  }
  return tgSend(target, bot.groupAnnouncementText(a, SITE_URL));
}

exports.memberActivity = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can view member activity.");
  const users = [];
  let pageToken;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    page.users.forEach((u) => users.push({
      uid: u.uid,
      creationTime: u.metadata.creationTime,
      lastSignInTime: u.metadata.lastSignInTime,
      lastRefreshTime: u.metadata.lastRefreshTime,
      disabled: u.disabled,
      claims: u.customClaims || {},
    }));
    pageToken = page.pageToken;
  } while (pageToken);
  const snap = await admin.firestore().collection("members").get();
  const members = new Map(snap.docs.map((d) => [d.id, d.data()]));
  const { rows, totals } = summarizeActivity(users, members, Date.now());
  return {
    generatedAt: Date.now(),
    totals,
    rows: rows.map((r) => ({
      uid: r.uid, name: r.name, department: r.department, lastActive: r.lastActive,
      daysSinceActive: r.daysSinceActive, neverReturned: r.neverReturned, telegram: r.telegram,
    })),
  };
});

/**
 * A member just posted in a project / event chat (the client calls this right
 * after its write; the message itself was authorised by firestore.rules).
 * 1. Stamps chatMeta/{kind}_{id} (last message time + author) for unread
 *    badges — once per message (processedAt), and only for the caller's own,
 *    fresh message, so a replayed or forged call changes nothing.
 * 2. Sends a Telegram notification to the chat's other members with a linked
 *    Telegram: at most one per chat per 10 minutes each (an @mention always
 *    gets through), and not to someone who has the chat open right now.
 * A callable rather than a Firestore trigger so it runs in the same region as
 * every other function, whatever the database's location.
 */
exports.chatMessageSent = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const { kind, id, msgId } = request.data || {};
  const bad = chat.badChatRef({ kind, id, msgId });
  if (bad) throw new HttpsError("invalid-argument", bad);
  const db = admin.firestore();
  const uid = request.auth.uid;

  const callerSnap = await db.collection("members").doc(uid).get();
  if ((request.auth.token.approved !== true && request.auth.token.admin !== true) || (callerSnap.exists && isArchivedMember(callerSnap.data()))) {
    throw new HttpsError("permission-denied", "Not an active member.");
  }

  return notifyChatMessage(db, kind, id, msgId, uid);
});

/**
 * Tell the chat's other members about a new message (Telegram), once: marks
 * the message processed, updates chatMeta, and remembers which Telegram
 * message went to whom (tgReplies, server-only) so a reply there can be posted
 * back into the chat. Only for a fresh message by `uid` (the app's sender, or a
 * Telegram reply the webhook just wrote).
 */
async function notifyChatMessage(db, kind, id, msgId, uid) {
  const msgRef = db.collection(kind).doc(id).collection("messages").doc(msgId);
  const metaRef = db.collection("chatMeta").doc(`${kind}_${id}`);
  const now = Date.now();
  const message = await db.runTransaction(async (tx) => {
    const [snap, metaSnap] = await Promise.all([tx.get(msgRef), tx.get(metaRef)]);
    if (!snap.exists) return null;
    const m = snap.data();
    const at = m.createdAt && m.createdAt.toMillis ? m.createdAt.toMillis() : 0;
    if (m.author !== uid || m.processedAt || now - at > chat.FRESH_MS) return null;
    tx.update(msgRef, { processedAt: FieldValue.serverTimestamp() });
    const prev = metaSnap.exists ? metaSnap.data() : {};
    const prevAt = prev.lastAt && prev.lastAt.toMillis ? prev.lastAt.toMillis() : 0;
    tx.set(metaRef, {
      ...(at >= prevAt ? { lastAt: m.createdAt, lastBy: uid } : {}),
      count: FieldValue.increment(1),
    }, { merge: true });
    return { ...m, at };
  });
  if (!message) return { notified: 0 };

  const itemSnap = await db.collection(kind).doc(id).get();
  if (!itemSnap.exists) return { notified: 0 };
  const item = itemSnap.data();

  // Resolve the chat's members (email references -> member ids), then read
  // just those members and their seen-times — not the whole members collection.
  const emails = chat.emailRefs(item);
  const emailToId = new Map();
  for (let i = 0; i < emails.length; i += 30) {
    const q = await db.collection("members").where("email", "in", emails.slice(i, i + 30)).get();
    q.docs.forEach((d) => emailToId.set(String(d.data().email || "").toLowerCase(), d.id));
  }
  const notifyRef = db.collection("chatNotify").doc(`${kind}_${id}`); // server-only (rules deny all)
  const lastNotified = (await notifyRef.get()).data() || {};
  const key = `${kind}_${id}`;
  const mentions = new Set(Array.isArray(message.mentions) ? message.mentions : []);
  // Read only who could still get a ping: not someone pinged in the last few
  // minutes (unless @mentioned), and "last seen" only for those on Telegram.
  const ids = chat.chatMemberIds(kind, item, emailToId)
    .filter((x) => /^[A-Za-z0-9_-]{1,128}$/.test(x))
    .filter((x) => chat.worthReading({ uid: x, authorId: uid, mentioned: mentions.has(x), lastNotifiedAt: lastNotified[x], now }));
  if (ids.length === 0) return { notified: 0 };
  const memberSnaps = await db.getAll(...ids.map((x) => db.collection("members").doc(x)));
  const linked = ids.filter((x, i) => memberSnaps[i].exists && memberSnaps[i].data().telegramChatId);
  const seenSnaps = linked.length ? await db.getAll(...linked.map((x) => db.collection("notificationState").doc(x))) : [];
  const seenOf = new Map(linked.map((x, i) => [x, seenSnaps[i]]));

  const recipients = [];
  ids.forEach((rid, i) => {
    const member = memberSnaps[i].exists ? memberSnaps[i].data() : null;
    const seenSnap = seenOf.get(rid);
    const seenAt = seenSnap && seenSnap.exists ? Number(((seenSnap.data() || {}).chatSeen || {})[key]) || 0 : 0;
    if (!mentions.has(rid) && !bot.wants(member, "chats")) return;
    if (chat.shouldNotify({ uid: rid, authorId: uid, member, mentioned: mentions.has(rid), lastNotifiedAt: lastNotified[rid], seenAt, now })) {
      recipients.push({ rid, member, mentioned: mentions.has(rid) });
    }
  });
  if (recipients.length === 0) return { notified: 0 };

  let sent = 0;
  const stamp = {};
  const replyMap = db.batch();
  // The author's real name, not the message's self-reported authorName (a
  // modified client could post as anyone).
  const authorDoc = await findOwnMemberDoc(db, uid, null).catch(() => null);
  const authorName = (authorDoc && authorDoc.data().name) || "Someone";
  await Promise.all(recipients.map(async ({ rid, member, mentioned }) => {
    const lang = i18n.langOf(member);
    const text = chat.chatNotifyText({
      kind, itemTitle: item.title || item.name, authorName,
      text: message.text, hasPhoto: !!(message.photo || message.photoPath), mentioned, lang,
      pollQuestion: message.poll && message.poll.question,
    }) + `\n\n${i18n.t(lang, "c.reply")}` + tgDashboardFooter(chat.chatRoute(kind, id));
    // Overnight, the newest message of each chat waits for the morning (a reply
    // to that one can't reach the chat, so the hint is dropped).
    const tgMsgId = await deliver(db, rid, member, delivery.isQuiet(now) ? text.replace(`\n\n${i18n.t(lang, "c.reply")}`, "") : text, null, { key: `chat_${kind}_${id}`, now });
    if (tgMsgId === null) return;
    if (tgMsgId === "held") { sent += 1; stamp[rid] = now; return; }
    sent += 1;
    stamp[rid] = now;
    if (tgMsgId) replyMap.set(db.collection("tgReplies").doc(`${member.telegramChatId}_${tgMsgId}`), { kind, id, member: rid, at: now });
  }));
  if (sent) await Promise.all([notifyRef.set(stamp, { merge: true }), replyMap.commit().catch((e) => console.warn("tgReplies:", e))]);
  return { notified: sent };
}

/**
 * Sign in from the Telegram Mini App (the bot's "Dashboard" button). Telegram
 * signs initData with the bot token; we check that signature and its age, then
 * the Telegram user must be a linked, active, approved member (linkedMember:
 * same bar as the bot's buttons). Returns a custom token for THEIR uid, so the
 * claims and member doc are the same as a normal sign-in. Needs no auth.
 */
exports.telegramSignIn = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  const initData = String((request.data || {}).initData || "");
  if (!initData || initData.length > 4096) throw new HttpsError("invalid-argument", "initData is required.");
  const verified = tgAuth.verifyWebAppInitData(initData, TELEGRAM_BOT_TOKEN.value(), Math.floor(Date.now() / 1000));
  if (!verified) throw new HttpsError("permission-denied", "This sign-in link isn't valid. Open the dashboard from the bot again.");
  const db = admin.firestore();
  const ctx = await linkedMember(db, verified.user.id);
  if (ctx.refusal) throw new HttpsError("permission-denied", tgActions.REFUSAL_REPLY[ctx.refusal] || "Not linked.");
  const uid = String(ctx.userRecord ? ctx.userRecord.uid : (ctx.member.uid || ctx.member.id));
  const token = await admin.auth().createCustomToken(uid);
  return { token };
});

/** Someone pressed "I'm going" in the app: the SU group's post shows the new count. */
exports.rsvpChanged = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  // Members only: a registered-but-unapproved account has no RSVP to report.
  if (request.auth.token.approved !== true && request.auth.token.admin !== true) throw new HttpsError("permission-denied", "Approved account required.");
  const id = String((request.data || {}).id || "");
  if (!tgActions.ID_RE.test(id)) throw new HttpsError("invalid-argument", "bad id");
  await refreshEventPost(admin.firestore(), id);
  return { ok: true };
});

/**
 * A member just thanked someone (kudos/{id}, written by the client and
 * authorised by firestore.rules). Notifies the recipient on Telegram — once
 * per kudos (processedAt), only for the caller's own, fresh kudos, so replays
 * or forged calls do nothing.
 */
exports.kudosSent = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const id = String((request.data || {}).id || "");
  if (!social.KUDOS_ID_RE.test(id)) throw new HttpsError("invalid-argument", "bad id");
  const db = admin.firestore();
  const uid = request.auth.uid;
  const ref = db.collection("kudos").doc(id);
  const now = Date.now();
  const kudos = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const k = snap.data();
    const at = k.createdAt && k.createdAt.toMillis ? k.createdAt.toMillis() : 0;
    if (k.from !== uid || k.processedAt || now - at > social.KUDOS_FRESH_MS) return null;
    tx.update(ref, { processedAt: FieldValue.serverTimestamp() });
    return k;
  });
  if (!kudos) return { notified: false };
  const toSnap = await db.collection("members").doc(String(kudos.to)).get();
  const to = toSnap.exists ? toSnap.data() : null;
  if (!to || isArchivedMember(to) || !to.telegramChatId || !bot.wants(to, "social")) return { notified: false };
  // The sender's real name, not the kudos' self-reported fromName.
  const fromDoc = await findOwnMemberDoc(db, uid, null).catch(() => null);
  if (fromDoc && fromDoc.data().name) kudos.fromName = fromDoc.data().name;
  const res = await deliver(db, String(kudos.to), to, social.kudosText(kudos, i18n.langOf(to)) + tgDashboardFooter("/app/profile"), null, { key: `kudos_${id}` });
  return { notified: res !== null };
});

/**
 * Telegram webhook. Handles /start <code> (link), /stop (unsubscribe), plain
 * messages and inline-button taps (callback_query). Verifies the secret header
 * so only Telegram can call it.
 */
exports.telegramWebhook = onRequest(
  { secrets: [TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET] },
  async (req, res) => {
    const expected = TELEGRAM_WEBHOOK_SECRET.value();
    // Fail closed: reject on mismatch AND when the secret isn't configured, so a
    // missing secret can never leave the webhook open to unauthenticated callers.
    if (!expected || req.get("X-Telegram-Bot-Api-Secret-Token") !== expected) {
      res.status(403).send("forbidden");
      return;
    }
    try {
      // The bot was added to / removed from a group.
      // A region's community group is handled first (regionsIo.js): connecting one
      // must not trigger the department-group welcome — the bot never posts there.
      if (req.body && req.body.my_chat_member) {
        if (!await regionsIo.onMembership(admin.firestore(), req.body.my_chat_member)) {
          await deptGroups.onMembership(admin.firestore(), req.body.my_chat_member);
        }
        res.status(200).send("ok");
        return;
      }
      // Someone joined / left a group where the bot is an admin (only region groups count it).
      if (req.body && req.body.chat_member) {
        await regionsIo.onChatMember(admin.firestore(), req.body.chat_member);
        res.status(200).send("ok");
        return;
      }
      const cq = req.body && req.body.callback_query;
      if (cq) {
        await handleTelegramPress(admin.firestore(), cq);
        res.status(200).send("ok");
        return;
      }
      const msg = req.body && req.body.message;
      const chatId = msg && msg.chat && msg.chat.id;
      const text = (msg && msg.text) || "";
      if (!chatId) { res.status(200).send("ok"); return; }

      const db = admin.firestore();

      if (bot.isGroupChat(msg.chat)) {
        await handleGroupMessage(db, msg);
        res.status(200).send("ok");
        return;
      }
      if (msg.chat.type && msg.chat.type !== "private") { res.status(200).send("ok"); return; }

      // Not linked yet (or just unlinking): answer in their Telegram app's language.
      const appLang = i18n.langFromCode(msg.from && msg.from.language_code);
      if (text.startsWith("/start")) {
        const code = text.split(/\s+/)[1];
        if (code) {
          const linkRef = db.collection("telegramLinks").doc(code);
          const linkSnap = await linkRef.get();
          // Codes are single-use AND time-limited: a forwarded link must not
          // bind someone's account indefinitely. The lifetime is set by the
          // issuer (short for self-service, longer for a link delivered by email
          // or an admin), so honour the stored expiresAt. Legacy docs written
          // before expiresAt existed fall back to createdAt + 15 minutes.
          const link = linkSnap.exists ? linkSnap.data() : null;
          const expiresAtMs = link?.expiresAt
            ? Date.parse(link.expiresAt)
            : (link?.createdAt?.toMillis ? link.createdAt.toMillis() + TELEGRAM_LINK_TTL_SELF_MS : 0);
          if (linkSnap.exists && Date.now() > expiresAtMs) {
            await linkRef.delete().catch(() => {});
            await tgSend(chatId, i18n.t(appLang, "start.expired"), undefined, appLang);
          } else if (linkSnap.exists) {
            const { uid, memberId } = linkSnap.data();
            const memberRef = db.collection("members").doc(String(memberId || uid));
            const memberSnap = await memberRef.get();
            // This Telegram already belongs to another active member? Refuse, and
            // keep the link: it may be someone else's, opened here by mistake.
            const holders = (await db.collection("members").where("telegramChatId", "==", String(chatId)).get())
              .docs.map((d) => ({ id: d.id, status: d.data().status, name: d.data().name }));
            if (memberSnap.exists && chatLinkConflict(holders, memberSnap.id)) {
              await tgSend(chatId, i18n.t(appLang, "start.taken"), undefined, appLang);
              res.status(200).send("ok");
              return;
            }
            // Escaped: the name is member-editable, and a stray & or < makes
            // Telegram reject the whole (parse_mode HTML) confirmation.
            await linkRef.delete().catch(() => {});
            if (!memberSnap.exists || isArchivedMember(memberSnap.data()) || isStubMember(memberSnap.data())) {
              // Never create a member doc from here: a stub doc with a chat id
              // would receive every members-only broadcast.
              await tgSend(chatId, i18n.t(appLang, "start.notMember"), undefined, appLang);
            } else {
              const name = escapeHtml(memberSnap.data().name || "there");
              // Their language from the profile, else their Telegram app's.
              const lang = i18n.LANGS.includes(memberSnap.data().lang) ? memberSnap.data().lang : appLang;
              await memberRef.update({ telegramChatId: String(chatId), telegramLinkedAt: new Date().toISOString(), telegramLostAt: FieldValue.delete() });
              await tgSend(chatId, i18n.t(lang, "start.connected", { name }), { inline_keyboard: [[bot.dashboardButton(SITE_URL, "/app", lang)]] }, lang);
            }
          } else {
            await tgSend(chatId, i18n.t(appLang, "start.expired"), undefined, appLang);
          }
        } else {
          await tgSend(chatId, i18n.t(appLang, "start.welcome"), undefined, appLang);
        }
      } else if (text.startsWith("/stop")) {
        const found = await db.collection("members").where("telegramChatId", "==", String(chatId)).get();
        const batch = db.batch();
        found.forEach((d) => batch.update(d.ref, { telegramChatId: FieldValue.delete() }));
        await batch.commit().catch(() => {});
        const was = found.docs.map((d) => d.data()).find((d) => i18n.LANGS.includes(d.lang));
        await tgSend(chatId, i18n.t(was ? was.lang : appLang, "start.stopped"), undefined, was ? was.lang : appLang);
      } else {
        await handlePrivateMessage(db, msg);
      }
      res.status(200).send("ok");
    } catch (err) {
      console.warn("telegramWebhook error:", err);
      res.status(200).send("ok");
    }
  }
);

/**
 * Announce a brand-new registration to admins via Telegram. Called by the client
 * during sign-up while the applicant is still (briefly) authenticated but NOT yet
 * approved — hence it can't use notifyTelegram (which requires an approved
 * account). Safe to allow an unapproved caller: it only sends a fixed-format
 * message about the CALLER'S OWN pending application (looked up server-side), so
 * it can't be used to send arbitrary content to members.
 *
 * Announced at most ONCE per application: the first call stamps `notifiedAt`
 * in a transaction and later calls are no-ops. Without that, an applicant could
 * call this in a loop and flood every admin's Telegram. (Applicants can't
 * update their application — rules make that admin-only — so they can't clear
 * the stamp to go again.)
 */
exports.notifyNewRegistration = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }
  const db = admin.firestore();
  const appRef = db.collection("applications").doc(request.auth.uid);
  // The transaction makes check-and-stamp atomic, so concurrent calls can't
  // both see "not yet announced" and both send.
  const a = await db.runTransaction(async (tx) => {
    const snap = await tx.get(appRef);
    const data = snap.exists ? (snap.data() || {}) : null;
    if (!shouldAnnounceRegistration(data)) return null;
    tx.update(appRef, { notifiedAt: new Date().toISOString() });
    return data;
  });
  if (!a) return { sent: 0 };

  // The applicant wrote these (no size limit in the rules): clipped, so an
  // oversized name can't push the notice past Telegram's limit and lose it.
  const who = escapeHtml(String(a.name || a.email || "Someone").slice(0, 100));
  const dept = a.department ? ` (${escapeHtml(String(a.department).slice(0, 80))})` : "";
  const text = `📝 <b>New registration:</b> ${who}${dept}\n⏳ Awaiting review in Applications.`
    + tgDashboardFooter("/app/applications");

  const membersSnap = await db.collection("members").get();
  let sent = 0;
  const msgs = [];
  await Promise.all(membersSnap.docs.map(async (d) => {
    const m = d.data() || {};
    if (isArchivedMember(m)) return;
    const isAdmin = m.isAdmin === true || m.role === "Admin";
    if (isAdmin && m.telegramChatId) {
      const id = await tgSendMsg(m.telegramChatId, text, bot.applicationButtons(request.auth.uid));
      if (id !== null) { sent += 1; if (id) msgs.push({ c: String(m.telegramChatId), m: id }); }
    }
  }));
  await recordMsgs(db, `app_${request.auth.uid}`, msgs);
  return { sent };
});

/**
 * The one-time "New event" announcement to EVERY active, linked member, with an
 * "I'm going" button. Triggered by notifyTelegram when the app reports that an
 * event was just created live or approved (context.action), but decided here:
 * the event must be open (live, not past), the caller must be an admin or one
 * of the event's own people, and it must not have been announced before —
 * `announcedAt` is stamped in a transaction, so it fires at most once per
 * event no matter how often (or by whom) it is requested. The text is built
 * from the stored event, never from client-supplied text.
 * @returns {Promise<number|null>} messages sent, or null when not announced
 */
async function announceEventOnce(db, eventId, callerUid, isAdmin) {
  if (!tgActions.ID_RE.test(String(eventId || ""))) return null;
  const ref = db.collection("events").doc(String(eventId));
  const event = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const ev = { id: snap.id, ...snap.data() };
    if (ev.announcedAt || !tgActions.isRsvpOpen(ev, tashkentToday()) || !tgActions.mayAnnounce(ev, callerUid, isAdmin)) return null;
    tx.update(ref, { announcedAt: new Date().toISOString() });
    return ev;
  });
  if (!event) return null;

  const members = await db.collection("members").get();
  let sent = 0;
  await Promise.all(members.docs.map(async (d) => {
    const m = d.data() || {};
    if (d.id === callerUid || isArchivedMember(m) || isStubMember(m) || !m.telegramChatId || !bot.wants(m, "events")) return;
    const lang = i18n.langOf(m);
    const text = notices.addWhy(tgActions.eventAnnouncementText(event, SITE_URL, lang), lang, notices.whyKey("events", event, [d.id, m.uid, m.email], { broadcast: true }));
    const id = await deliver(db, d.id, m, text, tgActions.keyboard([tgActions.rsvpButton(event, { lang })]), { key: `events_${event.id}`, record: `event_${event.id}` });
    if (id !== null) sent += 1;
  }));
  // The group isn't held: it has its own mute settings, and its post shows "N going".
  const target = await groupTargetFor(db, "postEvents");
  const groupId = target ? await tgSendMsg(target, tgActions.eventAnnouncementText(event, SITE_URL), bot.rsvpCountKeyboard(event, (event.going || []).length)) : null;
  if (groupId !== null && target) sent += 1;
  if (groupId) await recordMsgs(db, `event_${event.id}`, [], { group: { c: target, m: groupId } });
  // …and to the department groups it belongs to (their posts are recorded too, for "N going" and a cancellation).
  const deptPosts = await deptGroups.postItemOnce(db, "events", event).catch((e) => { console.warn("dept groups:", e); return []; });
  sent += deptPosts.length;
  if (deptPosts.length) await db.collection("tgMessages").doc(`event_${event.id}`).set({ groups: FieldValue.arrayUnion(...deptPosts), at: Date.now() }, { merge: true });
  console.log(`announceEventOnce: "${event.title}" sent to ${sent} chat(s).`);
  return sent;
}

/**
 * Send a Telegram DM to a set of members. Called by the app whenever something
 * happens. Recipients are resolved to their linked chat ids; unlinked members
 * and the actor themselves are skipped.
 *   data: { text, recipientIds?: string[], audience?: 'admins' | 'all' }
 */
// Edits to one item within this window update the message already sent.
const BUNDLE_MS = 10 * 60e3;

exports.notifyTelegram = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  // Must be an approved member (a bare Firebase Auth account isn't enough) —
  // otherwise an unapproved registrant could spam members directly.
  const approved = request.auth && (request.auth.token.approved === true || request.auth.token.admin === true);
  if (!approved) {
    throw new HttpsError("permission-denied", "Approved account required.");
  }
  const { text, recipientIds = [], audience, context } = request.data || {};
  if (!text || typeof text !== "string") {
    throw new HttpsError("invalid-argument", "text is required.");
  }
  // Telegram's own limit is 4096 chars; cap well below it so the callable can't
  // be used to pump huge payloads through the org bot.
  if (text.length > 2000) {
    throw new HttpsError("invalid-argument", "text is too long.");
  }

  const db = admin.firestore();
  // Like the rules' isApproved(): an archived member's ID token still says
  // approved for up to an hour, so their member doc decides (missing = fine,
  // invariant 3). And admin powers here — messaging anyone, `audience: all` —
  // need a FRESH admin check (invariant 8), not the token's claim: a removed
  // or archived admin could otherwise broadcast to every member for that hour.
  const me = await db.collection("members").doc(request.auth.uid).get();
  if (me.exists && isArchivedMember(me.data())) throw new HttpsError("permission-denied", "Approved account required.");
  const isAdmin = request.auth.token.admin === true && await requireAdmin(request, "admin").then(() => true, () => false);

  // A member's notices are rate-limited (30 per 10 minutes — far more than saving
  // things in the app sends; quick edits to one item bundle into one message anyway).
  if (!isAdmin) {
    const ref = db.collection("tgThrottle").doc(request.auth.uid); // server-only (catch-all rule)
    const allowed = await db.runTransaction(async (tx) => {
      const r = noticeThrottle(((await tx.get(ref)).data() || {}).times, Date.now());
      tx.set(ref, { times: r.times });
      return r.ok;
    });
    if (!allowed) return { sent: 0, throttled: true };
  }

  // A newly created (live) or just-approved event goes to everyone, once, as a
  // server-built announcement with an "I'm going" button — it replaces the
  // usual CRUD notice (whose recipients are all included anyway).
  if (context && context.col === "events" && ["created", "published"].includes(context.action)) {
    const announced = await announceEventOnce(db, context.id, request.auth.uid, isAdmin);
    if (announced !== null) return { sent: announced, announced: true };
  }
  // A just-published announcement also goes to the SU group (once).
  if (context && context.col === "announcements" && ["created", "published"].includes(context.action)) {
    await postAnnouncementToGroupOnce(db, context.id, request.auth.uid, isAdmin).catch((e) => console.warn("group post:", e));
  }
  // A proposal notice carries ✅ Approve / ❌ Deny for whoever may decide it
  // (display only — a press is re-authorised in handleApprovalPress).
  let proposal = null;
  let item = null;
  if (context && bot.COL_CODE[context.col] && tgActions.ID_RE.test(String(context.id || ""))) {
    const ps = await db.collection(context.col).doc(String(context.id)).get();
    item = ps.exists ? { id: ps.id, ...ps.data() } : null;
    const st = String((item && item.status) || "").toLowerCase();
    if (st === "proposed") proposal = item;
    // Decided on the website: the Approve / Deny buttons sent earlier show it.
    if (item && st && st !== "proposed") {
      const route = itemRoute(context.col, item.id);
      const ok = !["denied", "cancelled"].includes(st);
      await settleMsgs(db, `approval_${context.col}_${item.id}`, (l) => i18n.t(l, ok ? "set.approved" : "set.declined"), route).catch(() => {});
    }
    if (item && context.col === "events" && ["cancelled", "denied"].includes(st)) await markEventCancelled(db, item).catch(() => {});
    if (item && context.col === "meetings" && st === "completed") await sendMinutesOnce(db, item.id).catch((e) => console.warn("minutes:", e));
    // A new live project / meeting (created live or just approved) → its department groups, once.
    if (item && ["projects", "meetings"].includes(context.col) && ["created", "published"].includes(context.action)) {
      await deptGroups.postItemOnce(db, context.col, item).catch((e) => console.warn("dept groups:", e));
    }
    if (item && context.col === "announcements" && ["created", "published"].includes(context.action) && bot.mayPostAnnouncement(item, request.auth.uid, isAdmin)) {
      await deptGroups.postItemOnce(db, "announcements", item).catch((e) => console.warn("dept groups:", e));
    }
  }
  // "Deleted" only once it's really gone: an item that still exists can't be announced as deleted.
  if (context && context.action === "deleted" && item) return { sent: 0 };

  // Other notices about an event that's still open carry "I'm going".
  const rsvpOpen = context && context.col === "events" && tgActions.isRsvpOpen(item, tashkentToday());

  // The notice is built here, for each person: in their language, saying what
  // changed and why they got it. The client's `text` is only the fallback.
  const col = context && context.col;
  const changes = notices.cleanChanges(col, context && context.changes);
  // Only for the app's create / edit / approve / delete notices (a join notice, for one, is its own text).
  const NOTICE_ACTIONS = ["created", "updated", "published", "deleted"];
  const canBuild = !!col && notices.NOTICE_COLS.has(col) && NOTICE_ACTIONS.includes(context.action)
    && (!!item || (context.action === "deleted" && typeof context.title === "string"));
  const kind = canBuild ? notices.noticeKind(col, item || {}, context.action, changes) : null;
  const peopleIds = [...new Set(changes.flatMap((c) => (c.field === "people" ? [...c.added, ...c.removed] : [])))].slice(0, 20);
  const names = {};
  if (peopleIds.length) {
    const snaps = await db.getAll(...peopleIds.map((x) => db.collection("members").doc(x)));
    snaps.forEach((sn) => { if (sn.exists) names[sn.id] = sn.data().name || ""; });
  }
  const route = col && notices.NOTICE_COLS.has(col) ? (item ? itemRoute(col, item.id) : `/app/${col}`) : null;

  // The two other notices a member's action sends are built here too, from what's stored:
  // "X joined project Y" (the caller must be on it now) and a new suggestion (their own,
  // once). Anything else a non-admin asks for isn't sent: the client's free `text` only
  // goes out for admins (nudges, custom notices).
  let builtText = null;
  if (!canBuild && context && context.action === "joined" && col === "projects" && item) {
    const on = (item.assignedMembers || []).map(String);
    const myEmail = request.auth.token.email || null;
    if (on.includes(request.auth.uid) || (myEmail && on.includes(myEmail))) {
      const myName = me.exists ? me.data().name : "";
      builtText = notices.joinNoticeText(myName, item.title) + tgDashboardFooter(itemRoute("projects", item.id));
    }
  } else if (!canBuild && context && col === "suggestions" && context.action === "created" && tgActions.ID_RE.test(String(context.id || ""))) {
    const ss = await db.collection("suggestions").doc(String(context.id)).get();
    const sug = ss.exists ? ss.data() : null;
    const fresh = sug && String(sug.author) === request.auth.uid
      && await db.collection("botState").doc(`sugnote-${ss.id}`).create({ at: Date.now() }).then(() => true, () => false);
    if (fresh) builtText = notices.suggestionNoticeText(sug.title, sug.message || sug.description) + tgDashboardFooter("/app/suggestions");
  }
  if (!canBuild && !builtText && !isAdmin) return { sent: 0 };

  // A non-admin may only DM people actually involved in the item they touched —
  // not arbitrary members — and only if they are involved in it themselves.
  // Participants are resolved server-side from the referenced doc, so the
  // callable can't be driven as a mass-DM spam tool. Without a valid reference
  // (or when the caller isn't a participant) the list is dropped; they can still
  // reach admins via `audience`. Admins are exempt. See permittedRecipients.
  const requested = permittedRecipients({
    callerUid: request.auth.uid,
    callerEmail: request.auth.token.email || null,
    isAdmin,
    allowed: isAdmin ? new Set() : await allowedRecipientsFor(db, context),
    requested: recipientIds,
    cap: NON_ADMIN_RECIPIENT_CAP,
  });
  const uids = new Set(requested);

  // Broadcasting to *everyone* is limited to admins; a non-admin's "all"
  // request is downgraded to admins-only (needed for normal CRUD notices).
  const effectiveAudience = (audience === "all" && !isAdmin) ? "admins" : audience;

  // A plain change is news for the people on the item, not for every admin.
  if (kind !== "changed" && (effectiveAudience === "all" || effectiveAudience === "admins")) {
    const snap = await db.collection("members").get();
    snap.forEach((d) => {
      const m = d.data() || {};
      if (isArchivedMember(m) || isStubMember(m)) return; // former members get no notices
      if (effectiveAudience === "all" || m.isAdmin === true || m.role === "Admin") uids.add(d.id);
    });
  }

  uids.delete(request.auth.uid); // don't notify the person who triggered it
  if (uids.size === 0) return { sent: 0 };

  // Resolve chat ids and send. Archived (former) members are skipped even when
  // explicitly listed as recipients.
  // A published announcement to everyone respects "Announcements" in the
  // member's notification settings; notices about their own items always go.
  const isBroadcast = context && context.col === "announcements" && effectiveAudience === "all";
  let sent = 0;
  const now = Date.now();
  await Promise.all([...uids].map(async (uid) => {
    const snap = await db.collection("members").doc(uid).get();
    if (!snap.exists || isArchivedMember(snap.data())) return;
    const m = snap.data();
    if (isBroadcast && !requested.includes(uid) && !bot.wants(m, "announcements")) return;
    if (!m.telegramChatId) return;
    const lang = i18n.langOf(m);
    const withApproval = proposal && bot.showApprovalButtons(context.col, proposal, uid, m);
    let msg = builtText || text;
    if (canBuild) {
      msg = notices.buildNotice({ lang, col, item, action: context.action, changes, names, title: context.title, nowMs: now }).text
        + notices.whyLine(lang, notices.whyKey(col, item, [uid, m.uid, m.email], { isAdmin: m.isAdmin === true, broadcast: isBroadcast }))
        + tgDashboardFooter(route);
    }
    const markup = withApproval
      ? tgActions.keyboard([bot.approvalButtons(context.col, proposal, lang)])
      : (rsvpOpen ? tgActions.keyboard([tgActions.rsvpButton(item, { lang })]) : undefined);
    const key = item ? `${col}_${item.id}${kind === "changed" ? ":changed" : ""}` : null;
    // Several quick edits to one item: the message sent a few minutes ago is
    // updated in place (no new ping) instead of a new one each time.
    if (kind === "changed" && !withApproval && key && !delivery.isQuiet(now)) {
      const recentRef = db.collection("tgRecent").doc(`${uid}_${col}_${item.id}`);
      const recent = (await recentRef.get()).data();
      if (recent && now - recent.at < BUNDLE_MS && recent.c === String(m.telegramChatId)) {
        const merged = notices.mergeNotices(recent.text, msg);
        const out = delivery.footerToButton(merged, markup, m.telegramChatId, SITE_URL, lang);
        const ok = await tgCall("editMessageText", { chat_id: recent.c, message_id: recent.m, text: sanitizeTgHtml(out.text), parse_mode: "HTML", disable_web_page_preview: true, reply_markup: out.markup });
        if (ok) { await recentRef.set({ ...recent, text: merged, at: now }); sent += 1; return; }
      }
    }
    const id = await deliver(db, uid, m, msg, markup, {
      key, record: withApproval ? `approval_${context.col}_${proposal.id}` : null,
      merge: kind === "changed" ? notices.mergeNotices : null, now,
    });
    if (id !== null) sent += 1;
    if (kind === "changed" && id && key) {
      await db.collection("tgRecent").doc(`${uid}_${col}_${item.id}`).set({ c: String(m.telegramChatId), m: id, text: msg, at: now }).catch(() => {});
    }
  }));

  return { sent };
});


/**
 * Meeting minutes → each attendee and the organiser, once per meeting
 * (minutesSentAt, stamped in a transaction first): the notes plus that
 * person's own open action items with ✔️ Done. Sent when the meeting is marked
 * completed (notifyTelegram) or, failing that, by the hourly job 2 h after it
 * ended. Respects "Reminders" in the notification settings.
 */
async function sendMinutesOnce(db, meetingId) {
  if (!tgActions.ID_RE.test(String(meetingId || ""))) return 0;
  const ref = db.collection("meetings").doc(String(meetingId));
  const meeting = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const m = snap.exists ? { id: snap.id, ...snap.data() } : null;
    if (!bot.shouldSendMinutes(m, Date.now())) return null;
    tx.update(ref, { minutesSentAt: new Date().toISOString() });
    return m;
  });
  if (!meeting) return 0;
  const actionsSnap = await db.collection("actions").where("meetingId", "==", meeting.id).get();
  const open = actionsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((a) => !a.done);
  if (!String(meeting.notes || "").trim() && !open.length) return 0; // nothing to say
  let sent = 0;
  await Promise.all(bot.meetingPeople(meeting).map(async (pid) => {
    const ms = await db.collection("members").doc(String(pid)).get();
    const m = ms.exists ? ms.data() : null;
    if (!m || isArchivedMember(m) || !m.telegramChatId || !bot.wants(m, "reminders")) return;
    const mine = open.filter((a) => String(a.assignee) === String(pid) || (m.uid && String(a.assignee) === String(m.uid)));
    const lang = i18n.langOf(m);
    const rows = mine.filter((a) => !a.taskId).map((a) => tgActions.actionDoneButton(a, lang)).filter(Boolean).slice(0, 8);
    const text = notices.addWhy(bot.minutesText(meeting, mine, open.length - mine.length, SITE_URL, lang), lang, String(meeting.organizer) === String(pid) ? "why.organiser" : "why.attended");
    if (await deliver(db, String(pid), m, text, tgActions.keyboard(rows), { key: `minutes_${meeting.id}` }) !== null) sent += 1;
  }));
  return sent;
}

// Helpers the other function modules use (the Cloud Functions themselves are on `exports`).
exports.deliver = deliver;
exports.sendDueNotices = sendDueNotices;
exports.flushHeld = flushHeld;
exports.sendMinutesOnce = sendMinutesOnce;
