/**
 * Helpers every function module uses: the admin SDK, secrets, the admin/owner
 * guards, Telegram and email sending, audit log, links. No Cloud Functions here.
 * Split out of index.js, which only re-exports the functions.
 */
const { HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
// Modular import: identical in production, and (unlike admin.firestore.FieldValue)
// also defined inside the Functions emulator, so new code stays emulator-testable.
const { FieldValue } = require("firebase-admin/firestore");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const { adminDenialReason, parseOwnerIds, adminChangeDenial } = require("./guards");
const delivery = require("./delivery");

// A member with status 'archived' is a FORMER member: no notifications, no
// directory listing. (Access itself is revoked via claims in archiveMember.)
const isArchivedMember = (m) => ((m && m.status) || "") === "archived";
// A members/{uid} doc with no name isn't a real member — e.g. a stub the
// Telegram webhook used to create for an unapproved account that linked a
// chat. Broadcasts to everyone skip these (see telegramLinkDenial).
const isStubMember = (m) => !m || !String(m.name || "").trim();

admin.initializeApp();

/**
 * Gate for every admin-only callable. Checks the token claim AND re-reads the
 * caller's Auth account + member doc, because an archived/deleted admin's ID
 * token still says `admin: true` for up to ~1h — see adminDenialReason in
 * guards.js. Costs one Auth lookup + one doc read per admin call. Fails closed:
 * an unexpected lookup error propagates rather than letting the call through.
 */
async function requireAdmin(request, message) {
  if (!request.auth || request.auth.token.admin !== true) {
    throw new HttpsError("permission-denied", message);
  }
  const uid = request.auth.uid;
  const [userRecord, memberSnap] = await Promise.all([
    admin.auth().getUser(uid).catch((err) => {
      if (err.code === "auth/user-not-found") return null;
      throw err;
    }),
    admin.firestore().collection("members").doc(uid).get(),
  ]);
  const reason = adminDenialReason(request.auth.token, userRecord, memberSnap.exists ? memberSnap.data() : null);
  if (reason) {
    console.warn(`requireAdmin: refused ${uid}: ${reason}`);
    throw new HttpsError("permission-denied", message);
  }
}

/**
 * Who is an admin is the OWNER's decision alone (OWNER_UIDS in functions/.env,
 * i.e. the FUNCTIONS_ENV secret — see guards.adminChangeDenial). Call after
 * requireAdmin. Throws permission-denied with a plain reason.
 */
function requireOwner(request, action, targetUid) {
  const reason = adminChangeDenial({ callerUid: request.auth.uid, owners: parseOwnerIds(process.env.OWNER_UIDS), action, targetUid });
  if (reason) throw new HttpsError("permission-denied", reason);
}

// Gmail app password, stored in Secret Manager (not in the repo). The sender
// address is in functions/.env (MAIL_USER / MAIL_FROM), also gitignored.
const SMTP_PASSWORD = defineSecret("SMTP_PASSWORD");

// Telegram bot token (from @BotFather) and a webhook secret used to verify that
// incoming webhook calls really came from Telegram. Both stored in Secret Manager.
const TELEGRAM_BOT_TOKEN = defineSecret("TELEGRAM_BOT_TOKEN");
const TELEGRAM_WEBHOOK_SECRET = defineSecret("TELEGRAM_WEBHOOK_SECRET");

// Messages are sent with parse_mode: "HTML". Callers only ever need simple
// inline formatting (<b>…</b>), and user-supplied content is entity-escaped
// upstream. This strips every OTHER tag before sending, so a caller of the
// notifyTelegram callable can't smuggle a clickable <a href> phishing link (or
// any other markup) into a message delivered by the org's trusted bot. It only
// removes tags, so it never double-escapes already-escaped entities.
const TG_ALLOWED_TAGS = new Set(["b", "strong", "i", "em", "u", "s", "code", "pre"]);
function sanitizeTgHtml(text) {
  return String(text == null ? "" : text).replace(/<\/?([a-zA-Z0-9]+)(?:\s[^>]*)?>/g, (tag, name) => (
    TG_ALLOWED_TAGS.has(name.toLowerCase()) ? tag : ""
  ));
}

/**
 * Send a Telegram message to a chat. No-op-safe: never throws to the caller.
 * `replyMarkup` (optional) is an inline keyboard built SERVER-SIDE by
 * telegramActions.js — never pass one through from a client.
 */
async function tgSend(chatId, text, replyMarkup, lang) {
  return (await tgSendMsg(chatId, text, replyMarkup, lang)) !== null;
}

// In the browser tests only (the Functions emulator on a demo- project), every
// outgoing Bot API call is also written to tgOutbox, so a test can see what the
// bot would have sent — the real calls fail there (no network to Telegram).
// Never in production: both conditions are set only by the emulator.
const RECORD_OUTBOX = process.env.FUNCTIONS_EMULATOR === "true" && /^demo-/.test(String(process.env.GCLOUD_PROJECT || ""));
function recordOutbox(method, payload) {
  if (!RECORD_OUTBOX) return;
  admin.firestore().collection("tgOutbox").add({
    method, chatId: String(payload.chat_id || ""), text: String(payload.text || payload.caption || ""),
    markup: payload.reply_markup ? JSON.stringify(payload.reply_markup) : null, payload: JSON.stringify(payload), at: Date.now(),
  }).catch(() => {});
}

/**
 * Telegram said this private chat is gone (blocked / deleted — delivery.chatGone):
 * disconnect every member doc holding it and stamp telegramLostAt, so the
 * dashboard asks them to connect again instead of showing "connected" while
 * nothing reaches them. Never throws.
 */
async function markChatGone(chatId, description) {
  try {
    const db = admin.firestore();
    const found = await db.collection("members").where("telegramChatId", "==", String(chatId)).get();
    if (found.empty) return 0;
    const batch = db.batch();
    const at = new Date().toISOString();
    found.forEach((d) => batch.update(d.ref, { telegramChatId: FieldValue.delete(), telegramLostAt: at }));
    await batch.commit();
    console.warn(`Telegram chat ${chatId} is gone (${description}); disconnected ${found.size} member(s).`);
    return found.size;
  } catch (err) {
    console.warn("markChatGone failed:", err);
    return 0;
  }
}

/** A refused send: if it means the chat is gone, disconnect it (awaited, so a job's later sends see it). */
async function onSendRefused(chatId, status, bodyText) {
  let description = "";
  try { description = (JSON.parse(bodyText) || {}).description || ""; } catch { description = bodyText; }
  if (delivery.chatGone(status, description, chatId)) await markChatGone(chatId, description);
}

/** tgSend, returning the sent message's id (0 if Telegram didn't say), or null on failure. */
async function tgSendMsg(chatId, text, replyMarkup, lang = "en") {
  if (!chatId) return null;
  // The "🔗 Open in dashboard <link>" ending becomes an "📱 Open" button.
  ({ text, markup: replyMarkup } = delivery.footerToButton(text, replyMarkup, chatId, SITE_URL, lang));
  recordOutbox("sendMessage", { chat_id: chatId, text, reply_markup: replyMarkup });
  // Browser tests only: tgFakeFail/{chatId} makes this send fail as Telegram
  // would (e.g. 403 "bot was blocked by the user"). Never in production.
  if (RECORD_OUTBOX) {
    const fake = await admin.firestore().collection("tgFakeFail").doc(String(chatId)).get().catch(() => null);
    if (fake && fake.exists) {
      await onSendRefused(chatId, fake.data().status, JSON.stringify({ description: fake.data().description }));
      return null;
    }
  }
  const token = TELEGRAM_BOT_TOKEN.value();
  if (!token) {
    console.warn("TELEGRAM_BOT_TOKEN not set; skipping Telegram message.");
    return null;
  }
  try {
    const body = { chat_id: chatId, text: sanitizeTgHtml(text), parse_mode: "HTML", disable_web_page_preview: true };
    if (replyMarkup) body.reply_markup = replyMarkup;
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const bodyText = await res.text().catch(() => "");
      console.warn("tgSend failed:", res.status, bodyText);
      await onSendRefused(chatId, res.status, bodyText);
      return null;
    }
    const json = await res.json().catch(() => null);
    return (json && json.result && json.result.message_id) || 0;
  } catch (err) {
    console.warn("tgSend error:", err);
    return null;
  }
}

/** Call any other Bot API method (e.g. answerCallbackQuery). Never throws. */
async function tgCall(method, payload) {
  recordOutbox(method, payload || {});
  const token = TELEGRAM_BOT_TOKEN.value();
  if (!token) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) console.warn(`tg ${method} failed:`, res.status, await res.text().catch(() => ""));
    return res.ok;
  } catch (err) {
    console.warn(`tg ${method} error:`, err);
    return false;
  }
}

// Today's date in Tashkent (YYYY-MM-DD) — event dates are stored as local dates.
const tashkentToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Tashkent" });

/* ---------------------------------------------------------------------------
   Telegram account linking
   ---------------------------------------------------------------------------
   Telegram is the primary channel for this org (members are in Tashkent /
   Bukhara / Andijan, where it's the default messenger) and, unlike email, it has
   no spam filter. The constraint that shapes everything here: a bot CANNOT
   initiate contact — the member must tap /start first. So every path below is
   about getting a one-time deep link into the member's hands.
   ------------------------------------------------------------------------- */

// Self-service links are used immediately (the member is looking at the screen).
const TELEGRAM_LINK_TTL_SELF_MS = 15 * 60 * 1000;          // 15 minutes
// Links delivered by email or shared by an admin need time to be read/acted on;
// 15 minutes would expire before the member ever opened the message.
const TELEGRAM_LINK_TTL_DELIVERED_MS = 7 * 24 * 3600 * 1000; // 7 days

// The bot's @username, resolved from the token via getMe and cached per warm
// instance so we don't need a second config value that can drift from the token.
let _botUsername = null;
async function getBotUsername() {
  if (_botUsername) return _botUsername;
  const token = TELEGRAM_BOT_TOKEN.value();
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
    if (!res.ok) return null;
    const body = await res.json();
    _botUsername = body?.result?.username || null;
    return _botUsername;
  } catch (err) {
    console.warn("getBotUsername failed:", err);
    return null;
  }
}

/**
 * Mint a one-time link code for `uid` and return the t.me deep link (or null if
 * the bot username can't be resolved). Codes are single-use (the webhook deletes
 * them) and expire at `expiresAt`.
 */
/**
 * The caller's own member doc, resolved like the app's findOwnMember: by doc id,
 * then by a `uid` field, then (legacy docs with no uid) by email. A nameless
 * stub (see isStubMember) never counts, so an old stub at members/{uid} can't
 * shadow the member's real doc. Returns a DocumentSnapshot or null.
 */
async function findOwnMemberDoc(db, uid, email) {
  const col = db.collection("members");
  const byId = await col.doc(String(uid)).get();
  if (byId.exists && !isStubMember(byId.data())) return byId;
  const byUid = await col.where("uid", "==", String(uid)).limit(5).get();
  const named = byUid.docs.find((d) => !isStubMember(d.data()));
  if (named) return named;
  const e = String(email || "").trim();
  if (!e) return null;
  for (const value of [...new Set([e, e.toLowerCase()])]) {
    // eslint-disable-next-line no-await-in-loop
    const byEmail = await col.where("email", "==", value).limit(5).get();
    const legacy = byEmail.docs.find((d) => !d.data().uid && !isStubMember(d.data()));
    if (legacy) return legacy;
  }
  return null;
}

/** `memberId` is the member doc the webhook writes the chat id to (defaults to uid). */
async function createTelegramLink(db, uid, ttlMs, memberId = uid) {
  const code = `su${crypto.randomBytes(12).toString("base64url")}`;
  await db.collection("telegramLinks").doc(code).set({
    uid: String(uid),
    memberId: String(memberId),
    createdAt: FieldValue.serverTimestamp(),
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
  });
  const username = await getBotUsername();
  return { code, url: username ? `https://t.me/${username}?start=${code}` : null };
}

/** Escape user-provided text before embedding it in an HTML email. */
function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

/**
 * Send a transactional email via SMTP (Gmail). No-op-safe: if SMTP isn't
 * configured or there's no recipient, it just logs — it must never break the
 * calling operation (approval/rejection still succeeds).
 */
// Reuse one pooled SMTP connection across invocations on a warm instance, so we
// don't pay the Gmail TLS + auth handshake (the slow part) on every approval.
let _transporter = null;
function getTransporter() {
  const user = process.env.MAIL_USER;
  const pass = SMTP_PASSWORD.value();
  if (!user || !pass) return null;
  if (!_transporter) {
    _transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      pool: true,
      maxConnections: 1,
      auth: { user, pass },
    });
  }
  return _transporter;
}

/**
 * Build a DMARC-ALIGNED From header.
 *
 * We authenticate to smtp.gmail.com as MAIL_USER, so the From *address* must be
 * that same mailbox. Sending as any other address (a custom domain, a "noreply@"
 * that nobody owns) fails SPF/DKIM alignment and is filed as spam — or silently
 * rewritten by Gmail. MAIL_FROM is therefore treated as a DISPLAY NAME ONLY; the
 * address is always MAIL_USER. This makes the misconfiguration unrepresentable
 * rather than relying on whoever edits .env to know the rule.
 */
function buildFrom() {
  const user = process.env.MAIL_USER;
  const raw = String(process.env.MAIL_FROM || "").trim();
  // Accept either `Display Name <addr@x>` or a bare display name.
  const m = raw.match(/^"?([^"<]*)"?\s*<[^>]*>$/);
  const display = ((m ? m[1] : raw) || "Student Union Team").trim().replace(/"/g, "") || "Student Union Team";
  return `"${display}" <${user}>`;
}

/**
 * Derive a plain-text alternative from our HTML. Sending HTML-only is one of the
 * oldest spam signals there is — every real mail client expects multipart with a
 * text/plain part, and filters penalise its absence. Deliberately simple: our
 * emails are built by emailShell(), not arbitrary HTML.
 */
function htmlToText(html) {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, "$2 ($1)")
    .replace(/<\/(p|tr|div|h[1-6]|table)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n").map((l) => l.trim()).join("\n")
    .trim();
}

async function sendEmail(to, subject, html) {
  if (!to) return;
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("SMTP not configured; skipping email to", to);
    return;
  }
  try {
    await transporter.sendMail({
      from: buildFrom(),
      to,
      subject,
      html,
      // Multipart: text/plain alternative alongside the HTML (deliverability).
      text: htmlToText(html),
      headers: {
        // Marks this as a transactional/internal message rather than a campaign,
        // and gives filters the opt-out signal they now expect from bulk senders.
        "List-Unsubscribe": `<mailto:${process.env.MAIL_USER}?subject=unsubscribe>`,
        "Auto-Submitted": "auto-generated",
      },
    });
    console.log("Email sent to", to);
  } catch (err) {
    console.warn("sendEmail failed:", err);
  }
}

// A non-admin notify may only reach this many explicit recipients (a backstop
// on top of the participant validation below).
const NON_ADMIN_RECIPIENT_CAP = 40;

// Collections a CRUD notice can reference. Used to resolve which members are
// legitimate recipients of a non-admin's targeted notification.
const NOTIFY_COLLECTIONS = new Set(["projects", "events", "meetings", "announcements", "suggestions"]);

/**
 * Resolve the set of member ids legitimately involved in a referenced item
 * (assignees, attendees, organizer, proposer, routed manager, creator/author).
 * Used to stop a non-admin from fanning a notification out to arbitrary members.
 * Returns an empty set when the reference is missing/invalid or the doc is gone.
 */
async function allowedRecipientsFor(db, context) {
  const allowed = new Set();
  if (!context || typeof context !== "object") return allowed;
  const { col, id } = context;
  if (!NOTIFY_COLLECTIONS.has(col) || !id) return allowed;
  const snap = await db.collection(col).doc(String(id)).get();
  if (!snap.exists) return allowed;
  const d = snap.data() || {};
  const add = (v) => { if (v) allowed.add(String(v)); };
  (Array.isArray(d.assignedMembers) ? d.assignedMembers : []).forEach(add);
  (Array.isArray(d.attendees) ? d.attendees : []).forEach(add);
  [d.organizer, d.proposedBy, d.proposedTo, d.createdBy, d.author].forEach(add);
  return allowed;
}

/**
 * Append an entry to the admin audit trail (the `auditLog` collection). The actor
 * is taken from the authenticated caller. Best-effort: a logging failure must
 * never break the underlying admin action, so errors are swallowed.
 */
async function writeAudit(db, request, action, target = {}) {
  try {
    await db.collection("auditLog").add({
      action,
      actorUid: request.auth?.uid || null,
      actorEmail: request.auth?.token?.email || null,
      targetUid: target.uid || null,
      targetName: target.name || null,
      details: target.details || null,
      at: admin.firestore.FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.warn("writeAudit failed:", err);
  }
}

// Public dashboard URL used in email call-to-action buttons.
const SITE_URL = "https://su-dashboard-e7250.web.app";

// Bold "open the dashboard" footer that ends the bot's own messages (reminders,
// digest, registration pings). A BARE URL, never an <a> tag: sanitizeTgHtml
// strips anchors, and a plain URL shows its true destination. Deep-links to a
// section when given a route.
function tgDashboardFooter(route = "/app") {
  return `\n\n🔗 <b>Open in dashboard</b>\n${SITE_URL}${route}`;
}

/** Wrap email body content in a simple, branded, email-client-safe HTML shell. */
function emailShell({ heading, bodyHtml, ctaText, ctaUrl }) {
  const cta = ctaText && ctaUrl
    ? `<tr><td style="padding:20px 0 4px;"><a href="${ctaUrl}" style="display:inline-block;background:#9c1b2f;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 28px;border-radius:8px;">${ctaText}</a></td></tr>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0;"><tr><td align="center">`
    + `<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">`
    + `<tr><td style="background:#9c1b2f;padding:18px 32px;color:#ffffff;font-size:16px;font-weight:800;letter-spacing:.3px;">Student Union Team</td></tr>`
    + `<tr><td style="padding:28px 32px 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">`
    + `<tr><td style="font-size:20px;font-weight:800;padding-bottom:14px;">${heading}</td></tr>`
    + `<tr><td style="font-size:14px;line-height:1.6;color:#334155;">${bodyHtml}</td></tr>${cta}`
    + `</table></td></tr>`
    + `<tr><td style="padding:20px 32px 24px;color:#94a3b8;font-size:12px;">This is an automated message from the Student Union Team dashboard.</td></tr>`
    + `</table></td></tr></table></body></html>`;
}


/** Swap the buttons on every stored message for one link button, then forget them. */
async function settleMsgs(db, key, label, route) {
  const ref = db.collection("tgMessages").doc(key);
  const snap = await ref.get();
  if (!snap.exists) return 0;
  const msgs = snap.data().msgs || [];
  // label: a string, or (lang) => string for each person's own language.
  await Promise.all(msgs.map((x) => {
    const text = typeof label === "function" ? label(x.l || "en") : label;
    return tgCall("editMessageReplyMarkup", {
      chat_id: x.c, message_id: x.m,
      reply_markup: text ? { inline_keyboard: [[{ ...delivery.openButton(x.l || "en", SITE_URL, route, x.c), text }]] } : { inline_keyboard: [] },
    });
  }));
  await ref.delete().catch(() => {});
  return msgs.length;
}

module.exports = {
  NON_ADMIN_RECIPIENT_CAP,
  NOTIFY_COLLECTIONS,
  SITE_URL,
  SMTP_PASSWORD,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_LINK_TTL_DELIVERED_MS,
  TELEGRAM_LINK_TTL_SELF_MS,
  TELEGRAM_WEBHOOK_SECRET,
  TG_ALLOWED_TAGS,
  allowedRecipientsFor,
  buildFrom,
  createTelegramLink,
  emailShell,
  escapeHtml,
  findOwnMemberDoc,
  getBotUsername,
  getTransporter,
  htmlToText,
  isArchivedMember,
  isStubMember,
  requireAdmin,
  requireOwner,
  sanitizeTgHtml,
  sendEmail,
  settleMsgs,
  tashkentToday,
  tgCall,
  tgDashboardFooter,
  tgSend,
  tgSendMsg,
  writeAudit,
};
