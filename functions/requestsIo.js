// Requests — the I/O (decisions are pure in requests.js).
//
// requests/{id}: written by the requester (create, cancel — see the rules);
// decided only here, by requestDecide (the app) or a Telegram button
// (handlePress), both through decide(). The meeting / project an accepted
// request becomes is written here with the Admin SDK, shaped exactly as the
// rules would let the recipient create it themselves (requests.itemFromRequest).

const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { SITE_URL, TELEGRAM_BOT_TOKEN, findOwnMemberDoc, isArchivedMember, settleMsgs, tgDashboardFooter } = require("./shared");
const requests = require("./requests");
const tgActions = require("./telegramActions");
const bot = require("./telegramBot");
const notices = require("./notices");
const i18n = require("./i18n");
const deptGroups = require("./deptGroups");
const { deliver } = require("./telegram");

const FRESH_MS = 10 * 60e3;
const accountId = (m) => String(m.uid || m.id);
const itemRoute = (col, id) => (col === "projects" ? `/app/projects/${encodeURIComponent(id)}` : `/app/${col}?open=${encodeURIComponent(id)}`);

/** A member doc by account id (doc id, then a uid field), as { id, ...data } or null. */
async function memberByAccount(db, id) {
  if (!id) return null;
  const byId = await db.collection("members").doc(String(id)).get();
  if (byId.exists) return { id: byId.id, ...byId.data() };
  const byUid = await db.collection("members").where("uid", "==", String(id)).limit(1).get();
  return byUid.empty ? null : { id: byUid.docs[0].id, ...byUid.docs[0].data() };
}

/** The caller as a member, with their live claims (not the token's). */
async function callerOf(db, request) {
  const [userRecord, snap] = await Promise.all([
    admin.auth().getUser(request.auth.uid).catch(() => null),
    findOwnMemberDoc(db, request.auth.uid, request.auth.token.email),
  ]);
  // uid = the caller's verified account, never the doc's own `uid` field (guards.memberOwnsAccount).
  const member = snap ? { id: snap.id, ...snap.data(), uid: request.auth.uid } : null;
  return { member, isAdmin: ((userRecord && userRecord.customClaims) || {}).admin === true, refusal: tgActions.memberDenialReason(member, userRecord) };
}

/**
 * Accept or decline request `id` as `actor`. Accepting writes the new item and
 * the request in one transaction. Returns { ok, reason?, col?, itemId?, item? }.
 */
async function decide(db, { id, actor, actorIsAdmin, accept, slot = null, note = "" }) {
  const ref = db.collection("requests").doc(String(id));
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const req = snap.exists ? { id: snap.id, ...snap.data() } : null;
    const denial = requests.decideDenial({ req, actor, accept, slot });
    if (denial) return { ok: false, reason: denial, req };
    const now = new Date().toISOString();
    if (!accept) {
      tx.update(ref, { status: "declined", decidedAt: now, declineNote: String(note || "").trim().slice(0, 300) });
      return { ok: true, req };
    }
    const col = requests.COL[req.kind];
    const approvals = await tx.get(db.collection("settings").doc("approvals"));
    const needsApproval = !(approvals.exists && approvals.data()[col] === false);
    const newRef = db.collection(col).doc();
    const { data } = requests.itemFromRequest({
      req, newId: newRef.id, recipientId: accountId(actor), recipient: actor, requesterId: String(req.from), slot,
      needsApproval, recipientIsAdmin: actorIsAdmin, nowIso: now,
    });
    tx.set(newRef, data);
    tx.update(ref, { status: "accepted", decidedAt: now, result: { col, id: newRef.id }, ...(req.kind === "meeting" ? { chosenSlot: requests.slotsOf(req)[slot] } : {}) });
    return { ok: true, req, col, itemId: newRef.id, item: data };
  });
  if (!result.ok) return result;
  await afterDecision(db, { ...result, actor, accept, note }).catch((e) => console.warn("request follow-up:", e));
  return result;
}

/** Tell everyone: the buttons settle, the requester hears, a proposal reaches the manager, a live item its groups. */
async function afterDecision(db, { req, col, itemId, item, actor, accept, note }) {
  const route = accept ? itemRoute(col, itemId) : "/app";
  await settleMsgs(db, `request_${req.id}`, (l) => i18n.t(l, accept ? "rq.doneYes" : "rq.doneNo"), route).catch(() => {});
  const requester = await memberByAccount(db, req.from);
  if (requester && !isArchivedMember(requester) && requester.telegramChatId) {
    const text = requests.resultMessage({ req, accepted: accept, recipientName: actor.name, item, note, l: i18n.langOf(requester) }) + tgDashboardFooter(route);
    await deliver(db, requester.id, requester, text, null, { key: `request_${req.id}:decided` });
  }
  if (!accept) return;
  const full = { ...item, id: itemId };
  if (item.status === "proposed") {
    // As the app's own proposal notice: to the routed manager, or to the admins when there's none.
    const ids = item.proposedTo ? [String(item.proposedTo)] : (await db.collection("members").where("isAdmin", "==", true).get()).docs.map((d) => d.id);
    await Promise.all(ids.map(async (mid) => {
      const m = await memberByAccount(db, mid);
      if (!m || isArchivedMember(m) || !m.telegramChatId) return;
      const lang = i18n.langOf(m);
      const text = notices.buildNotice({ lang, col, item: full, action: "created" }).text + tgDashboardFooter(itemRoute(col, itemId));
      const markup = bot.showApprovalButtons(col, full, m.id, m) ? tgActions.keyboard([bot.approvalButtons(col, full, lang)]) : null;
      await deliver(db, m.id, m, text, markup, { key: `${col}_${itemId}`, record: `approval_${col}_${itemId}` });
    }));
  } else {
    await deptGroups.postItemOnce(db, col, full);
  }
}

/* ---------- Telegram: the request's buttons ---------- */

/** A press on a request's buttons (r:<id>:<choice>). `ctx` is linkedMember's. */
async function handlePress(db, cq, parsed, ctx, answer) {
  const res = await decide(db, { id: parsed.id, actor: ctx.member, actorIsAdmin: ctx.isAdmin, accept: parsed.accept, slot: parsed.slot });
  if (!res.ok) return answer(requests.DENIAL_REPLY[res.reason] || "Sorry, that didn't work.");
  return answer(parsed.accept ? "✅ Accepted" : "Declined");
}

/* ---------- The app's callables ---------- */

/**
 * After the app creates a request: send it to the person asked, with buttons.
 * Only for the caller's own, fresh, not-yet-announced request (stamped
 * notifiedAt), so replays and forged ids do nothing.
 */
exports.requestSent = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const id = String((request.data || {}).id || "");
  if (!requests.ID_RE.test(id)) throw new HttpsError("invalid-argument", "bad id");
  const db = admin.firestore();
  const ref = db.collection("requests").doc(id);
  const mine = await db.collection("requests").where("from", "==", request.auth.uid).get();
  if (requests.tooManyPings(mine.docs.map((d) => d.data()), Date.now())) return { notified: false, throttled: true };
  const req = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const r = { id: snap.id, ...snap.data() };
    const at = r.createdAt && r.createdAt.toMillis ? r.createdAt.toMillis() : 0;
    if (r.from !== request.auth.uid || r.notifiedAt || r.status !== "pending" || Date.now() - at > FRESH_MS) return null;
    tx.update(ref, { notifiedAt: new Date().toISOString() });
    return r;
  });
  if (!req) return { notified: false };
  const [to, from] = await Promise.all([memberByAccount(db, req.to), memberByAccount(db, req.from)]);
  if (!to || isArchivedMember(to) || !to.telegramChatId) return { notified: false };
  const lang = i18n.langOf(to);
  const { text, markup } = requests.requestMessage(req, (from && from.name) || "A teammate", lang, SITE_URL);
  const res = await deliver(db, to.id, to, text, markup, { key: `request_${id}`, record: `request_${id}` });
  return { notified: res !== null };
});

/** The app's Accept / Decline: { id, accept, slot?, note? }. */
exports.requestDecide = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const { id, accept, slot, note } = request.data || {};
  if (!requests.ID_RE.test(String(id || "")) || typeof accept !== "boolean") throw new HttpsError("invalid-argument", "bad request");
  if (slot != null && ![0, 1, 2].includes(slot)) throw new HttpsError("invalid-argument", "bad slot");
  const db = admin.firestore();
  const caller = await callerOf(db, request);
  if (caller.refusal) throw new HttpsError("permission-denied", "Active members only.");
  const res = await decide(db, { id, actor: caller.member, actorIsAdmin: caller.isAdmin, accept, slot: slot == null ? null : slot, note: typeof note === "string" ? note : "" });
  if (!res.ok) throw new HttpsError(res.reason === "not-yours" ? "permission-denied" : "failed-precondition", requests.DENIAL_REPLY[res.reason]);
  return { ok: true, col: res.col || null, id: res.itemId || null, status: res.item ? res.item.status : "declined" };
});

module.exports = { ...exports, decide, handlePress };
