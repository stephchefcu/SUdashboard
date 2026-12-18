// Department tools — regions: the I/O. Decisions are pure in regions.js.
//
// regions/{id}              the region (clients: the department's leads write
//                           name / manager / head; the server writes the counts).
// tgRegionGroups/{chatId}   server-only: which community group counts for which
//                           region. Kept apart from tgGroups so nothing that posts
//                           to department groups can ever reach a community group:
//                           the bot never posts in these.
// regionLinks/{code}        server-only: a pending "Connect group" link (30 min).
// regionDays/{region_day}   server-only: today's counts + poster hashes, deleted
//                           after regions.DAY_KEEP days.
// regionStats/{region_day}  server-only: the day's counts, kept (for the health
//                           signals in phase 2). The region doc carries what the
//                           app shows (memberCount, last7, weekly, monthly).

const admin = require("firebase-admin");
const { FieldValue } = require("firebase-admin/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const {
  TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, tgCall, tgSendMsg, getBotUsername, escapeHtml,
  findOwnMemberDoc, isArchivedMember, requireAdmin, writeAudit,
} = require("./shared");
const directory = require("./directory");
const R = require("./regions");
const deptGroups = require("./deptGroups");

const groupsCol = (db) => db.collection("tgRegionGroups");
const regionsCol = (db) => db.collection("regions");
const dayRef = (db, regionId, day) => db.collection("regionDays").doc(`${regionId}_${day}`);
const isGroupChat = (c) => !!c && (c.type === "group" || c.type === "supergroup");

// Emulator only (a demo- project), like shared.recordOutbox: Telegram can't be
// reached there, so tgFakeCount/{chatId} { count } answers getChatMemberCount.
const FAKE_TG = process.env.FUNCTIONS_EMULATOR === "true" && /^demo-/.test(String(process.env.GCLOUD_PROJECT || ""));

/** A Bot API call whose result we need: { ok, result, status, description }. */
async function tgResult(method, payload) {
  if (FAKE_TG) {
    if (method === "getChatMemberCount") {
      const f = await admin.firestore().collection("tgFakeCount").doc(String(payload.chat_id)).get();
      return f.exists ? { ok: true, result: Number(f.data().count) || 0 } : { ok: false, status: 400, description: "Bad Request: chat not found" };
    }
    return { ok: false, status: 0, description: "emulator" };
  }
  const token = TELEGRAM_BOT_TOKEN.value();
  if (!token) return { ok: false, status: 0, description: "no token" };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload || {}),
    });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok && body.ok === true, result: body.result, status: res.status, description: body.description || "" };
  } catch (err) {
    return { ok: false, status: 0, description: String(err && err.message) };
  }
}

const hashSecret = () => {
  try { return TELEGRAM_WEBHOOK_SECRET.value() || "region-posters"; } catch { return "region-posters"; }
};

/* ---------- Who is calling ---------- */

/** An active member (claim + a non-archived member doc), and whether they're a (fresh) admin. */
async function callerOf(request, db) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const t = request.auth.token || {};
  if (t.approved !== true && t.admin !== true) throw new HttpsError("permission-denied", "Not an active member.");
  const own = await findOwnMemberDoc(db, request.auth.uid, t.email).catch(() => null);
  if (own && isArchivedMember(own.data())) throw new HttpsError("permission-denied", "Not an active member.");
  const isAdmin = t.admin === true && await requireAdmin(request, "no").then(() => true, () => false);
  const member = own ? { ...own.data(), id: own.id, uid: own.data().uid || request.auth.uid } : { id: request.auth.uid, uid: request.auth.uid };
  return { member, isAdmin };
}

async function regionAndDept(db, regionId) {
  if (typeof regionId !== "string" || !regionId || regionId.length > 128 || regionId.includes("/")) {
    throw new HttpsError("invalid-argument", "Which region?");
  }
  const snap = await regionsCol(db).doc(regionId).get();
  if (!snap.exists) throw new HttpsError("not-found", "That region doesn't exist.");
  const region = { ...snap.data(), id: snap.id };
  const d = await db.collection("departments").doc(String(region.deptId)).get();
  const dept = d.exists ? { ...d.data(), id: d.id } : null;
  return { region, dept };
}

function requireLead(dept, who) {
  if (who.isAdmin || R.isLead(dept, who.member)) return;
  throw new HttpsError("permission-denied", "Only the department's head, a deputy or an admin can do this.");
}

/* ---------- Connecting a community group ---------- */

let checkedUpdates = false;
/**
 * Joins and leaves arrive as chat_member updates only when the webhook asks
 * for them (Telegram leaves them out by default). Ask once per instance.
 */
async function ensureChatMemberUpdates() {
  if (checkedUpdates || FAKE_TG) return;
  const info = await tgResult("getWebhookInfo", {});
  if (!info.ok || !info.result || !info.result.url) return;
  const allowed = Array.isArray(info.result.allowed_updates) ? info.result.allowed_updates : [];
  if (allowed.includes("chat_member")) { checkedUpdates = true; return; }
  const wanted = [...new Set([...(allowed.length ? allowed : ["message", "edited_message", "callback_query", "my_chat_member"]), "chat_member"])];
  const set = await tgResult("setWebhook", { url: info.result.url, secret_token: TELEGRAM_WEBHOOK_SECRET.value(), allowed_updates: wanted });
  if (set.ok) checkedUpdates = true;
}

/** The members count, now. Null when Telegram won't say. */
async function memberCount(chatId) {
  const r = await tgResult("getChatMemberCount", { chat_id: chatId });
  return r.ok && Number.isFinite(Number(r.result)) ? Number(r.result) : null;
}

/** Connect this chat to the link's region (replacing the region's old group, if any). */
async function linkGroup(db, chat, link, botAdmin, by = null) {
  const chatId = String(chat.id);
  const regionRef = regionsCol(db).doc(link.regionId);
  const title = String(chat.title || "").slice(0, 120);
  const now = new Date().toISOString();
  const result = await db.runTransaction(async (tx) => {
    const [rs, ls] = await Promise.all([tx.get(regionRef), tx.get(db.collection("regionLinks").doc(link.code))]);
    if (!rs.exists || !ls.exists) return null;
    const region = rs.data();
    const old = await tx.get(groupsCol(db).where("regionId", "==", link.regionId));
    const others = old.docs.filter((d) => d.id !== chatId);
    others.forEach((d) => tx.delete(d.ref));
    tx.set(groupsCol(db).doc(chatId), {
      chatId, regionId: link.regionId, deptId: region.deptId || link.deptId, title, botAdmin: botAdmin === true, linkedAt: now, linkedBy: link.byMember,
    });
    // No chat id on the region doc: the department's members read it, and a chat
    // id plus the bot token is enough to post as the bot.
    tx.update(regionRef, { group: { title, botAdmin: botAdmin === true, linkedAt: now, linkedBy: link.byMember, lost: false } });
    tx.delete(ls.ref);
    return { region: { ...region, id: rs.id }, left: others.map((d) => d.id) };
  });
  if (!result) return false;
  // Added to the group before without a code, the bot took it for a department's group
  // (a welcome with "Set up"). A region's group is never posted to: forget that.
  const wasDept = await deptGroups.removeGroup(db, chatId).catch((e) => { console.error("region link: removeGroup", e); return null; });
  if (wasDept && wasDept.welcomeMsgId && wasDept.status !== "active") {
    await tgCall("deleteMessage", { chat_id: chatId, message_id: wasDept.welcomeMsgId }).catch(() => {});
  }
  for (const old of result.left) await tgCall("leaveChat", { chat_id: old });
  const count = await memberCount(chatId);
  if (count !== null) await regionRef.update({ memberCount: count, countedAt: now });
  await ensureChatMemberUpdates().catch(() => {});
  const name = escapeHtml(result.region.name || "the region");
  const adminNote = botAdmin === true ? "" : "\n\n⚠️ Make me an <b>admin</b> in the group (no rights needed), or I can't see joins and activity.";
  // Someone else's Telegram used the link: say who, so a wrong group is noticed (Disconnect undoes it).
  const other = by && by.id && String(by.id) !== String(link.byChat)
    ? ` — added by <b>${escapeHtml([by.first_name, by.last_name].filter(Boolean).join(" ") || (by.username ? `@${by.username}` : "someone else"))}</b>`
    : "";
  await tgSendMsg(link.byChat, `✅ <b>${escapeHtml(title || "The group")}</b> is now ${name}'s community group${other}.\n\nI'll count members and activity there every day. I don't post in the group and never keep what people write.${adminNote}`);
  return true;
}

async function unlinkGroup(db, group, { leave = true } = {}) {
  await groupsCol(db).doc(String(group.chatId)).delete();
  const ref = regionsCol(db).doc(String(group.regionId));
  const r = await ref.get();
  if (r.exists) await ref.update({ group: FieldValue.delete() });
  if (leave) await tgCall("leaveChat", { chat_id: group.chatId });
}

/**
 * A my_chat_member update. True when it was about a region group (connected
 * here, or already one) — then the department-group code never sees it, so no
 * welcome is posted in a community group.
 */
async function onMembership(db, upd) {
  const chat = upd && upd.chat;
  if (!isGroupChat(chat)) return false;
  const chatId = String(chat.id);
  const status = upd.new_chat_member && upd.new_chat_member.status;
  const snap = await groupsCol(db).doc(chatId).get();
  if (snap.exists) {
    const group = snap.data();
    if (["left", "kicked"].includes(status)) {
      await unlinkGroup(db, group, { leave: false });
    } else {
      const botAdmin = status === "administrator";
      await snap.ref.update({ title: String(chat.title || group.title || "").slice(0, 120), botAdmin });
      const ref = regionsCol(db).doc(String(group.regionId));
      if ((await ref.get()).exists) await ref.update({ "group.botAdmin": botAdmin, "group.title": String(chat.title || group.title || "").slice(0, 120) });
    }
    return true;
  }
  if (!["member", "administrator"].includes(status)) return false;
  const fromId = upd.from && upd.from.id;
  if (!fromId) return false;
  const q = await db.collection("regionLinks").where("byChat", "==", String(fromId)).get();
  const now = Date.now();
  const link = q.docs.map((d) => ({ ...d.data(), code: d.id }))
    .filter((l) => !R.linkDenial(l, { fromId, now, sameAccount: true }))
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))[0];
  if (!link) return false;
  await linkGroup(db, chat, link, status === "administrator");
  return true;
}

/**
 * A message in a group. True when the group is a region's community group (it
 * was counted, and nothing else may answer there), or the message was a
 * "/start <code>" that connected it.
 */
async function onGroupMessage(db, msg) {
  const chat = msg && msg.chat;
  if (!isGroupChat(chat)) return false;
  const chatId = String(chat.id);
  const snap = await groupsCol(db).doc(chatId).get();
  if (!snap.exists) {
    const m = /^\/start(?:@\w+)?\s+(\S+)/.exec(String(msg.text || ""));
    if (!m || !R.isLinkCode(m[1])) return false;
    const ls = await db.collection("regionLinks").doc(m[1]).get();
    const link = ls.exists ? { ...ls.data(), code: ls.id } : null;
    if (R.linkDenial(link, { fromId: msg.from && msg.from.id })) return false;
    const me = await tgResult("getChatMember", { chat_id: chatId, user_id: Number(String(TELEGRAM_BOT_TOKEN.value() || "").split(":")[0]) || 0 });
    await linkGroup(db, chat, link, !!(me.ok && me.result && me.result.status === "administrator"), msg.from);
    return true;
  }
  const group = snap.data();
  if (msg.migrate_to_chat_id) {
    const newId = String(msg.migrate_to_chat_id);
    await groupsCol(db).doc(newId).set({ ...group, chatId: newId });
    await snap.ref.delete();
    return true;
  }
  const c = R.countMessage(msg);
  if (!c.messages && !c.joins && !c.leaves) return true;
  const day = R.tashkentDay(Date.now());
  const patch = {
    regionId: group.regionId, deptId: group.deptId || null, day,
    messages: FieldValue.increment(c.messages), joins: FieldValue.increment(c.joins), leaves: FieldValue.increment(c.leaves),
  };
  if (c.poster) patch.posters = FieldValue.arrayUnion(R.posterHash(hashSecret(), c.poster));
  await dayRef(db, group.regionId, day).set(patch, { merge: true });
  return true;
}

/** A chat_member update (the bot is an admin there): a join or a leave. */
async function onChatMember(db, upd) {
  const chat = upd && upd.chat;
  if (!isGroupChat(chat)) return;
  const snap = await groupsCol(db).doc(String(chat.id)).get();
  if (!snap.exists) return;
  const c = R.memberChange(upd);
  if (!c.joins && !c.leaves) return;
  const group = snap.data();
  const day = R.tashkentDay(Date.now());
  await dayRef(db, group.regionId, day).set({
    regionId: group.regionId, deptId: group.deptId || null, day,
    joins: FieldValue.increment(c.joins), leaves: FieldValue.increment(c.leaves), chatMemberEvents: true,
  }, { merge: true });
}

/* ---------- The daily count ---------- */

/** The head of region's poster hash (their linked Telegram id = their private chat id). */
async function headHashOf(db, region) {
  if (!region.headId) return null;
  const m = await db.collection("members").doc(String(region.headId)).get();
  const chatId = m.exists && m.data().telegramChatId;
  return chatId ? R.posterHash(hashSecret(), String(chatId)) : null;
}

/**
 * Count every connected group for `day` (yesterday, when run after midnight):
 * the member count from Telegram, the day's numbers kept in regionStats, and
 * the region doc's memberCount / last7 / weekly. Then drop old poster hashes
 * and expired links.
 */
async function countRegions(db, now = Date.now()) {
  const today = R.tashkentDay(now);
  const day = R.addDays(today, -1);
  const gs = await groupsCol(db).get();
  let counted = 0;
  for (const g of gs.docs) {
    const group = g.data();
    const regionRef = regionsCol(db).doc(String(group.regionId));
    const rs = await regionRef.get();
    if (!rs.exists) { await g.ref.delete(); continue; }
    const region = rs.data();
    const live = await tgResult("getChatMemberCount", { chat_id: group.chatId });
    const gone = !live.ok && [400, 403].includes(live.status) && /not found|kicked|forbidden|deactivated/i.test(live.description || "");
    const members = live.ok ? Number(live.result) || 0 : (Number(region.memberCount) || 0);
    const refs = Array.from({ length: R.DAY_KEEP }, (_, i) => dayRef(db, group.regionId, R.addDays(day, -i)));
    const days = (await db.getAll(...refs)).filter((s) => s.exists).map((s) => s.data());
    const headHash = await headHashOf(db, region);
    const last7 = R.lastWeek(days, day, headHash);
    const y = days.find((d) => d.day === day) || {};
    const batch = db.batch();
    batch.set(db.collection("regionStats").doc(`${group.regionId}_${day}`), {
      regionId: group.regionId, deptId: region.deptId || null, day, members,
      messages: Number(y.messages) || 0, joins: Number(y.joins) || 0, leaves: Number(y.leaves) || 0,
      posters: Array.isArray(y.posters) ? y.posters.length : 0, headPosted: !!headHash && Array.isArray(y.posters) && y.posters.includes(headHash),
      counted: live.ok,
    });
    const patch = { last7, countedAt: new Date(now).toISOString(), ...R.trackPresence(region, days, day, headHash) };
    if (live.ok) {
      patch.memberCount = members;
      patch.weekly = R.pushWeekly(region.weekly, day, members);
      patch.monthly = R.pushMonthly(region.monthly, day, members);
    }
    if (gone) patch["group.lost"] = true;
    batch.update(regionRef, patch);
    await batch.commit();
    counted += 1;
  }
  const old = await db.collection("regionDays").where("day", "<", R.addDays(today, -R.DAY_KEEP)).get();
  const expired = await db.collection("regionLinks").where("expiresAt", "<", new Date(now - 864e5).toISOString()).get();
  for (const d of [...old.docs, ...expired.docs]) await d.ref.delete();
  return { counted, purged: old.size };
}

exports.regionCounts = onSchedule(
  { schedule: "10 0 * * *", timeZone: "Asia/Tashkent", secrets: [TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET] },
  async () => { await countRegions(admin.firestore()); },
);

/* ---------- Callables ---------- */

/** "Connect group": a one-time link that adds the bot to a group, as an admin, for this region. */
exports.regionGroupLink = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  const db = admin.firestore();
  const who = await callerOf(request, db);
  const { region, dept } = await regionAndDept(db, (request.data || {}).regionId);
  requireLead(dept, who);
  if (!who.member.telegramChatId) throw new HttpsError("failed-precondition", "Connect your Telegram first (your profile → Connect Telegram).");
  const code = R.newLinkCode();
  const expiresAt = new Date(Date.now() + R.LINK_TTL_MS).toISOString();
  await db.collection("regionLinks").doc(code).set({
    regionId: region.id, deptId: region.deptId || null, byMember: who.member.id, byChat: String(who.member.telegramChatId),
    expiresAt, createdAt: new Date().toISOString(),
  });
  const username = await getBotUsername().catch(() => null);
  return { url: R.startGroupUrl(username, code), code, botUsername: username, expiresAt };
});

/** "Disconnect": the bot leaves the region's group and stops counting it. */
exports.regionGroupUnlink = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  const db = admin.firestore();
  const who = await callerOf(request, db);
  const { region, dept } = await regionAndDept(db, (request.data || {}).regionId);
  requireLead(dept, who);
  const gs = await groupsCol(db).where("regionId", "==", region.id).get();
  for (const g of gs.docs) await unlinkGroup(db, g.data());
  if (gs.empty && region.group) await regionsCol(db).doc(region.id).update({ group: FieldValue.delete() });
  return { ok: true };
});

/**
 * Move a member into or out of a department. A member's department decides
 * what they see ("Your department"), so they can't change it themselves (the
 * rules lock the field on self-edits): an admin can, or the department's head
 * (into or out of their own department).
 */
exports.setMemberDepartment = onCall(async (request) => {
  const db = admin.firestore();
  const who = await callerOf(request, db);
  const d = request.data || {};
  const memberId = String(d.memberId || "");
  const to = String(d.department == null ? "" : d.department).trim();
  if (!memberId || memberId.length > 128 || memberId.includes("/") || to.length > 80) throw new HttpsError("invalid-argument", "Which member, and where to?");
  const [ts, ds] = await Promise.all([db.collection("members").doc(memberId).get(), db.collection("departments").get()]);
  const target = ts.exists ? { ...ts.data(), id: ts.id } : null;
  const departments = ds.docs.map((x) => ({ ...x.data(), id: x.id }));
  const denial = R.moveDenial({ isAdmin: who.isAdmin, caller: who.member, departments, target, to });
  if (denial) throw new HttpsError("permission-denied", denial);
  if ((target.department || "") === to) return { changed: false };
  await ts.ref.update({ department: to });
  // Leaving a department takes their place in it too: deputy, regional manager, head of region.
  // (The rules already refuse them by department; this keeps the lists true.)
  const left = departments.find((x) => x.name && x.name === (target.department || ""));
  let cleared = [];
  if (left) {
    const regs = R.hasRegions(left) ? (await db.collection("regions").where("deptId", "==", left.id).get()).docs.map((x) => ({ ...x.data(), id: x.id })) : [];
    const undo = R.leavingDept(left, regs, target);
    const batch = db.batch();
    if (undo.deputyIds) batch.update(db.collection("departments").doc(left.id), { deputyIds: undo.deputyIds });
    undo.regions.forEach((x) => batch.update(db.collection("regions").doc(x.id), x.patch));
    if (undo.deputyIds || undo.regions.length) await batch.commit();
    cleared = undo.regions.map((x) => x.name);
  }
  const dirRef = db.collection("directory").doc(memberId);
  const [m2, dir] = await Promise.all([ts.ref.get(), dirRef.get()]);
  const change = directory.directoryChange(memberId, m2.data(), dir.exists ? dir.data() : undefined);
  if (change && change.set) await dirRef.set(change.set);
  await writeAudit(db, request, "setMemberDepartment", { uid: target.uid || memberId, name: target.name || null, details: { from: target.department || "", to, cleared } });
  return { changed: true, cleared };
});

module.exports = { ...exports, onMembership, onGroupMessage, onChatMember, countRegions, linkGroup, callerOf, regionAndDept, tgResult };
