const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
// Modular import: identical in production, and (unlike admin.firestore.FieldValue)
// also defined inside the Functions emulator, so new code stays emulator-testable.
const { FieldValue } = require("firebase-admin/firestore");
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const { adminDenialReason, permittedRecipients, shouldAnnounceRegistration, telegramLinkDenial, parseOwnerIds, adminChangeDenial } = require("./guards");
const { isLiveItem, isPastLiveEvent } = require("./scheduling");
const tgActions = require("./telegramActions");
const bot = require("./telegramBot");
const tgAuth = require("./telegramAuth");
const i18n = require("./i18n");
const notices = require("./notices");
const delivery = require("./delivery");
const { sendTaskReminders, sendActionReminders } = require("./taskReminders");
const { summarizeActivity } = require("./activity");
const chat = require("./chat");
const social = require("./social");
const { sendBirthdayGreetings } = require("./birthdayGreetings");
const { sendMonthlyHighlights } = require("./monthlyHighlights");
const morning = require("./morningBrief");
const directory = require("./directory");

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

/** tgSend, returning the sent message's id (0 if Telegram didn't say), or null on failure. */
async function tgSendMsg(chatId, text, replyMarkup, lang = "en") {
  if (!chatId) return null;
  // The "🔗 Open in dashboard <link>" ending becomes an "📱 Open" button.
  ({ text, markup: replyMarkup } = delivery.footerToButton(text, replyMarkup, chatId, SITE_URL, lang));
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
      console.warn("tgSend failed:", res.status, await res.text().catch(() => ""));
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

/**
 * Keep a public `directory` collection in sync with `members`, holding only
 * non-sensitive fields (name/role/department). This lets the logged-out
 * registration page show a "reports to" manager picker WITHOUT exposing the
 * full member documents (email, phone, birthDate, telegram, ...). The members
 * collection itself is locked to authenticated reads in firestore.rules.
 *
 * Event-triggered functions aren't available in this project's Firestore
 * region, so changes are pushed instead: the app calls `memberChanged` after it
 * writes a member doc, and approve / archive / restore / delete write the entry
 * themselves. This scheduled reconcile is only the backstop (console edits,
 * a failed call), so it runs hourly — it used to poll every 5 minutes, reading
 * the whole members + directory collections 288 times a day. The decisions live
 * in functions/directory.js (unit-tested).
 *
 * The orphaned-account check (a full listUsers sweep) rides along once a day.
 */
exports.syncDirectory = onSchedule({ schedule: "17 * * * *", timeZone: "Asia/Tashkent" }, async () => {
  const db = admin.firestore();
  const [membersSnap, directorySnap] = await Promise.all([
    db.collection("members").get(),
    db.collection("directory").get(),
  ]);
  const members = new Map(membersSnap.docs.map((d) => [d.id, d.data() || {}]));
  const existing = new Map(directorySnap.docs.map((d) => [d.id, d.data() || {}]));
  const { sets, deletes } = directory.planDirectorySync(members, existing);

  // Idle runs (nothing changed) do no writes at all — just the two reads.
  const writes = [
    ...sets.map((entry) => (b) => b.set(db.collection("directory").doc(entry.id), entry)),
    ...deletes.map((id) => (b) => b.delete(db.collection("directory").doc(id))),
  ];
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    writes.slice(i, i + 400).forEach((w) => w(batch));
    await batch.commit();
  }
  if (writes.length > 0) {
    console.log(`syncDirectory: reconciled ${writes.length} change(s) across ${membersSnap.size} member(s).`);
  }

  if (!directory.isOrphanCheckHour()) return;
  // Piggy-backed integrity check — see reportOrphanedAccounts. Wrapped so a
  // failure here can never stop the directory itself from syncing.
  try {
    await reportOrphanedAccounts(db, new Set(members.keys()));
  } catch (err) {
    console.warn("syncDirectory: orphan check failed (directory sync unaffected):", err);
  }
});

/**
 * The app just wrote these member docs: bring their directory entries in step
 * now instead of waiting for the hourly syncDirectory. Any active member may
 * call it, because it only mirrors what the member docs already say — a forged
 * or repeated call re-copies the same public fields and changes nothing else.
 */
exports.memberChanged = onCall(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  if (request.auth.token.approved !== true && request.auth.token.admin !== true) {
    throw new HttpsError("permission-denied", "Not an active member.");
  }
  const ids = directory.cleanMemberIds((request.data || {}).ids);
  if (!ids) throw new HttpsError("invalid-argument", `Pass 1–${directory.MAX_IDS} member ids.`);
  const db = admin.firestore();
  const memberRefs = ids.map((id) => db.collection("members").doc(id));
  const dirRefs = ids.map((id) => db.collection("directory").doc(id));
  const snaps = await db.getAll(...memberRefs, ...dirRefs);
  const batch = db.batch();
  let changed = 0;
  ids.forEach((id, i) => {
    const m = snaps[i].exists ? snaps[i].data() : undefined;
    const prev = snaps[ids.length + i].exists ? snaps[ids.length + i].data() : undefined;
    const change = directory.directoryChange(id, m, prev);
    if (change && change.set) { batch.set(dirRefs[i], change.set); changed += 1; }
    if (change && change.delete) { batch.delete(dirRefs[i]); changed += 1; }
  });
  if (changed > 0) await batch.commit();
  return { changed };
});

/**
 * Flag Auth accounts that still hold an `approved`/`admin` claim but have no
 * member document.
 *
 * This state grants FULL access to member PII while being invisible everywhere
 * in the app — absent from Team, the org chart, staffing counts and every
 * notification path — and unmanageable, because there is no member row to
 * archive or delete. It is produced by removing a member doc directly (console
 * or script) instead of going through deleteMember, which revokes claims first.
 * firestore.rules deliberately read a missing doc as "not archived" (so
 * script-seeded admins aren't locked out), which is exactly what makes the
 * account keep working. Nothing else in the system detects it.
 *
 * A seeded admin legitimately has a claim and no doc, so that is NOT flagged.
 * The distinguishing signal is an application document: someone who came
 * through the normal registration flow should have ended up with a member doc,
 * so claim + application + no member doc means one went missing.
 *
 * Audit entries use a deterministic id (`orphan-<uid>-<date>`) so a persisting
 * problem records at most one entry per account per day.
 */
async function reportOrphanedAccounts(db, allMemberIds) {
  const orphans = [];
  let pageToken;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    for (const u of page.users) {
      const c = u.customClaims || {};
      if (c.approved !== true && c.admin !== true) continue;
      if (allMemberIds.has(u.uid)) continue;
      const appSnap = await db.collection("applications").doc(u.uid).get();
      if (!appSnap.exists) continue;   // seeded admin, not an orphan — by design
      orphans.push({ uid: u.uid, name: (appSnap.data() || {}).name || null, admin: c.admin === true });
    }
    pageToken = page.pageToken;
  } while (pageToken);

  if (orphans.length === 0) return;

  console.error(
    `syncDirectory: ${orphans.length} APPROVED account(s) with no member doc — ` +
    `full PII access while invisible to the app: ` +
    orphans.map((o) => `${o.name || "?"} (${o.uid})`).join(", "),
  );

  const day = new Date().toISOString().slice(0, 10);
  await Promise.all(orphans.map((o) => db.collection("auditLog")
    .doc(`orphan-${o.uid}-${day}`)
    .set({
      action: "orphaned_account_detected",
      actorUid: null,
      actorEmail: null,
      targetUid: o.uid,
      targetName: o.name,
      details: `Approved account with no member doc${o.admin ? " (ADMIN)" : ""}. `
        + "Restore the member doc, or run deleteMember to revoke access.",
      at: admin.firestore.FieldValue.serverTimestamp(),
    })
    .catch((err) => console.warn("orphan audit write failed:", err))));
}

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
 */
exports.finishPastEvents = onSchedule({ schedule: "15 0 * * *", timeZone: "Asia/Tashkent" }, async () => {
  const db = admin.firestore();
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

/**
 * Approve a pending applicant (admin only):
 * - Creates/updates the member profile from admin-provided data.
 * - Grants access by setting the `approved` custom claim (and `admin` if the
 *   assigned role is Admin).
 * - Marks the application approved.
 * Authentication itself is handled by Firebase Auth; this function only manages
 * authorization (claims) and the member profile.
 */
exports.approveMember = onCall({ secrets: [SMTP_PASSWORD, TELEGRAM_BOT_TOKEN] }, async (request) => {
  await requireAdmin(request, "Only administrators can approve members.");
  const { uid, memberData } = request.data || {};
  if (!uid || !memberData || typeof memberData !== "object") {
    throw new HttpsError("invalid-argument", "uid and memberData are required.");
  }

  const db = admin.firestore();
  const role = memberData.role || "Member";
  const isAdmin = role === "Admin";
  // Approving straight in as an admin is making an admin: owner only.
  if (isAdmin) requireOwner(request, "add", uid);

  await approveApplicant(db, uid, memberData, request);
  await settleMsgs(db, `app_${uid}`, "✅ Approved · Open", "/app/applications").catch(() => {});
  return { success: true, message: `Member ${uid} approved.` };
});

/**
 * Approve an applicant: member profile, claims, application status, directory
 * entry, then the welcome email + Telegram, and the audit entry. Shared by the
 * approveMember callable and the Telegram button. `request` = who did it
 * ({ auth: { uid, token } }), for the audit trail. Callers check permission.
 */
async function approveApplicant(db, uid, memberData, request) {
  const role = memberData.role || "Member";
  const isAdmin = role === "Admin";
  // Strip any client-supplied privilege flags; privilege is derived from role.
  const { isAdmin: _ia, status: _s, ...safe } = memberData;
  const memberDoc = {
    ...safe,
    id: uid,
    uid,
    role,
    isAdmin,
    status: "active",
  };

  // Core operations are independent — run them concurrently so the client isn't
  // waiting on three sequential round-trips. The member-doc read (for an
  // existing telegramChatId, e.g. a re-approval of a linked member) is safe to
  // run alongside the merge write because the write never touches that field.
  const [, , , existingSnap] = await Promise.all([
    db.collection("members").doc(uid).set(memberDoc, { merge: true }),
    admin.auth().setCustomUserClaims(uid, { approved: true, admin: isAdmin }),
    db.collection("applications").doc(uid).set({ status: "approved" }, { merge: true }),
    db.collection("members").doc(uid).get(),
    // Mirror into the public directory inline so the newly-approved member is
    // immediately selectable as a "reports to" manager on the registration page,
    // without waiting for the periodic syncDirectory reconcile.
    db.collection("directory").doc(uid).set({
      id: uid,
      name: memberDoc.name || "",
      role,
      department: memberDoc.department || "General",
    }),
  ]);

  // Notify the applicant: email always; Telegram only if they've already linked
  // (a brand-new member can't link before approval, so it's usually a no-op).
  // Sent concurrently; a failed notification must never fail the approval.
  const chatId = safe.telegramChatId || existingSnap.data()?.telegramChatId;

  // Embed a ready-to-tap Telegram link in the approval email. This is the single
  // highest-leverage moment to get a member linked: it's the one message they're
  // guaranteed to be waiting for, and Telegram is the only channel that reaches
  // them reliably afterwards. Without this, linking is discoverable ONLY from
  // inside the app — which they have to already be using. Best-effort: never let
  // a link failure block the approval.
  let linkUrl = null;
  if (!chatId) {
    try {
      ({ url: linkUrl } = await createTelegramLink(db, uid, TELEGRAM_LINK_TTL_DELIVERED_MS));
    } catch (err) {
      console.warn("approveMember: could not mint a Telegram link:", err);
    }
  }
  const telegramBlock = linkUrl
    ? `<p style="margin:0 0 12px;">📣 <strong>Turn on notifications</strong> — tap the button below and press <strong>Start</strong> in Telegram. `
      + `This is how you'll hear about meetings, deadlines and events (the link works for 7 days):</p>`
      + `<p style="margin:0 0 16px;"><a href="${linkUrl}" style="color:#9c1b2f;font-weight:700;">Connect Telegram →</a></p>`
    : `<p style="margin:0;">Tip: once you're in, open your profile and <strong>Connect Telegram</strong> to get instant notifications.</p>`;

  await Promise.allSettled([
    sendEmail(
      memberData.email,
      "You're approved — welcome to the Student Union Team 🎉",
      emailShell({
        heading: `Welcome, ${escapeHtml(memberData.name) || "there"}! 🎉`,
        bodyHtml: `<p style="margin:0 0 12px;">Good news — your registration has been <strong>approved</strong> and your account is now active.</p>`
          + `<p style="margin:0 0 12px;">Sign in with your email <strong>${escapeHtml(memberData.email)}</strong> and the password you chose when registering.</p>`
          + telegramBlock,
        ctaText: "Sign in to the dashboard",
        ctaUrl: SITE_URL,
      }),
    ),
    chatId
      ? tgSend(chatId, `🎉 <b>Approved!</b> Hi ${escapeHtml(memberData.name) || "there"}, your Student Union account is now active. Sign in with your email and password.`
        + tgDashboardFooter("/app"))
      : Promise.resolve(),
  ]);

  await writeAudit(db, request, "member_approved", { uid, name: memberData.name, details: `role: ${role}` });
}

/**
 * Reject a pending application (admin only): records the decision + an optional
 * reason. By policy, email is reserved for approvals only, so no email is sent
 * here — the applicant sees the outcome reflected in the dashboard.
 */
exports.rejectApplication = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can reject applications.");
  const { uid, reason } = request.data || {};
  if (!uid) {
    throw new HttpsError("invalid-argument", "uid is required.");
  }

  const db = admin.firestore();
  await db.collection("applications").doc(uid)
    .set({ status: "rejected", rejectionReason: reason || "" }, { merge: true });

  await writeAudit(db, request, "application_rejected", { uid, details: reason || "" });
  await settleMsgs(db, `app_${uid}`, "❌ Rejected · Open", "/app/applications").catch(() => {});
  return { success: true };
});

/**
 * Promote an existing member to administrator (admin only):
 * - Sets { admin: true, approved: true } custom claims on the target user.
 * - Updates isAdmin on the member document for UI consistency.
 * Refuses to promote an archived (former) member — see the guard below.
 */
exports.promoteToAdmin = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can promote members to admin.");
  const { targetUid } = request.data || {};
  if (!targetUid) {
    throw new HttpsError("invalid-argument", "Target UID is required.");
  }
  requireOwner(request, "add", targetUid);

  const db = admin.firestore();

  // A FORMER member must not be promotable. This grants `approved: true` as well
  // as `admin`, so promoting an archived account would re-approve it by a side
  // door while its doc still reads 'archived' — a contradictory half-restored
  // state. It isn't an access hole (isApproved()/isAdmin() in the rules also
  // check the doc, so they'd stay locked out), but restoring must be the explicit
  // restoreMember decision, not a side effect of promoting. Mirrors the archived
  // check adminTelegramLinkCode already makes.
  //
  // A MISSING doc is deliberately NOT treated as archived, matching isArchived()
  // in firestore.rules: script-seeded admins may hold a claim without a doc, and
  // failing closed here would make them unpromotable.
  const targetSnap = await db.collection("members").doc(String(targetUid)).get();
  if (targetSnap.exists && isArchivedMember(targetSnap.data())) {
    throw new HttpsError("failed-precondition", "That member is archived. Restore them before promoting.");
  }

  await admin.auth().setCustomUserClaims(targetUid, { admin: true, approved: true });
  await db.collection("members").doc(targetUid).update({ isAdmin: true }).catch((err) => {
    console.warn(`Could not update member doc isAdmin flag for ${targetUid}:`, err);
  });

  await writeAudit(db, request, "member_promoted_to_admin", { uid: targetUid });
  return { success: true, message: `User ${targetUid} promoted to admin.` };
});

/**
 * Take admin rights away (owner only). Keeps the person an approved member.
 * Their refresh tokens are revoked so the app picks the change up at once; the
 * database rules read the claim from the ID token they already hold, so there
 * it takes effect when that token expires (within the hour). Every admin
 * callable re-reads the claim (requireAdmin), so those stop immediately.
 */
exports.removeAdmin = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can do this.");
  const targetUid = String((request.data || {}).targetUid || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(targetUid)) throw new HttpsError("invalid-argument", "Target UID is required.");
  requireOwner(request, "remove", targetUid);
  const user = await admin.auth().getUser(targetUid).catch(() => null);
  if (!user) throw new HttpsError("not-found", "That account no longer exists.");
  const claims = user.customClaims || {};
  if (claims.admin !== true) return { success: true, message: "They weren't an admin." };
  await admin.auth().setCustomUserClaims(targetUid, { ...claims, admin: false, approved: claims.approved !== false });
  await admin.auth().revokeRefreshTokens(targetUid).catch(() => {});
  const db = admin.firestore();
  const ref = db.collection("members").doc(targetUid);
  const snap = await ref.get();
  if (snap.exists) {
    // The doc's isAdmin / role "Admin" are UI mirrors (and route admin-only
    // Telegram notices), so keep them in step with the claim.
    const patch = { isAdmin: false };
    if (snap.data().role === "Admin") patch.role = "Member";
    await ref.update(patch).catch((err) => console.warn("removeAdmin doc:", err));
  }
  await writeAudit(db, request, "admin_removed", { uid: targetUid, name: (snap.exists && snap.data().name) || user.displayName || null });
  return { success: true };
});

/**
 * Who the admins really are — read from the Auth accounts' claims, not the
 * member docs' isAdmin mirror — for Settings → Admins. Admins only.
 * { meOnly: true } skips the listing (the app asks once whether you're the owner).
 */
exports.adminRoster = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can see this.");
  const owners = parseOwnerIds(process.env.OWNER_UIDS);
  const me = { uid: request.auth.uid, isOwner: owners.has(request.auth.uid), ownerConfigured: owners.size > 0 };
  if ((request.data || {}).meOnly) return me;
  const users = [];
  let pageToken;
  do {
    const page = await admin.auth().listUsers(1000, pageToken);
    page.users.forEach((u) => { if ((u.customClaims || {}).admin === true) users.push(u); });
    pageToken = page.pageToken;
  } while (pageToken);
  const db = admin.firestore();
  const docs = users.length ? await db.getAll(...users.map((u) => db.collection("members").doc(u.uid))) : [];
  const admins = users.map((u, i) => {
    const m = docs[i] && docs[i].exists ? docs[i].data() : null;
    return {
      uid: u.uid, name: (m && m.name) || u.displayName || "", email: u.email || "", department: (m && m.department) || "",
      avatar: (m && m.avatar) || "", isOwner: owners.has(u.uid), disabled: !!u.disabled,
      archived: !!m && m.status === "archived", hasMemberDoc: !!m,
    };
  }).sort((a, b) => Number(b.isOwner) - Number(a.isOwner) || a.name.localeCompare(b.name));
  return { ...me, admins };
});

/**
 * Change a member's email (admin only). Email is the Firebase Auth sign-in
 * identity, so this updates Auth AND the member document together to keep them
 * in sync — something the client can't do (it can only write the doc). Tolerates
 * manually-added members that have no Auth account by updating just their doc.
 */
exports.changeMemberEmail = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can change a member's email.");
  const { uid, email } = request.data || {};
  if (!uid || !email) {
    throw new HttpsError("invalid-argument", "uid and email are required.");
  }
  const clean = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    throw new HttpsError("invalid-argument", "Please provide a valid email address.");
  }

  const db = admin.firestore();
  let authUpdated = false;
  try {
    await admin.auth().updateUser(String(uid), { email: clean });
    authUpdated = true;
  } catch (err) {
    // A manually-added member may have no Auth account — then just update the
    // doc. Anything else (email-already-in-use, invalid) is surfaced.
    if (err.code !== "auth/user-not-found") {
      throw new HttpsError("failed-precondition", err.message || "Could not update the sign-in email.");
    }
  }
  await db.collection("members").doc(String(uid)).set(
    { email: clean, emailLowerCase: clean },
    { merge: true },
  );
  await writeAudit(db, request, "member_email_changed", { uid: String(uid), details: clean });
  return { success: true, authUpdated };
});

/**
 * Archive a member (admin only) — real offboarding, not just a directory flag:
 * - Marks the member doc status 'archived' (+ archivedAt). This is what actually
 *   locks them out on the next request: firestore.rules checks the doc, because
 *   claim changes alone don't invalidate an ID token the client already holds.
 * - Revokes the `approved`/`admin` claims, DISABLES the Auth account and revokes
 *   refresh tokens, so they can neither sign in again nor mint a fresh token.
 * - Removes their public directory entry immediately.
 * Tolerates doc-only members that have no Auth account. Reversible via
 * restoreMember.
 */
exports.archiveMember = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can archive members.");
  const { uid } = request.data || {};
  if (!uid) {
    throw new HttpsError("invalid-argument", "uid is required.");
  }
  if (String(uid) === request.auth.uid) {
    throw new HttpsError("failed-precondition", "You cannot archive your own account.");
  }

  const db = admin.firestore();
  const ref = db.collection("members").doc(String(uid));
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError("not-found", "Member not found.");
  }
  const m = snap.data() || {};

  await Promise.all([
    ref.set({ status: "archived", archivedAt: new Date().toISOString() }, { merge: true }),
    db.collection("directory").doc(String(uid)).delete().catch(() => {}),
  ]);
  try {
    await admin.auth().setCustomUserClaims(String(uid), { approved: false, admin: false });
    await admin.auth().updateUser(String(uid), { disabled: true });
    await admin.auth().revokeRefreshTokens(String(uid));
  } catch (err) {
    // Doc-only members (added manually, never registered) have no Auth account.
    if (err.code !== "auth/user-not-found") {
      throw new HttpsError("internal", err.message || "Could not revoke the member's access.");
    }
  }

  await writeAudit(db, request, "member_archived", { uid: String(uid), name: m.name });
  return { success: true };
});

/**
 * Permanently delete a member (admin only).
 *
 * Deleting the member DOC alone is not enough — it was actively dangerous.
 * firestore.rules deliberately treat a MISSING member doc as "not archived" (so
 * script-seeded admins holding a claim without a doc aren't locked out), so a
 * member whose doc was deleted while their `approved` claim survived kept full
 * access indefinitely. Access is therefore revoked BEFORE anything is deleted,
 * and the Auth account is removed last so the email is freed for a future
 * re-registration.
 *
 * Irreversible — use archiveMember when the intent is reversible offboarding.
 */
exports.deleteMember = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can delete members.");
  const { uid } = request.data || {};
  if (!uid) {
    throw new HttpsError("invalid-argument", "uid is required.");
  }
  if (String(uid) === request.auth.uid) {
    throw new HttpsError("failed-precondition", "You cannot delete your own account.");
  }

  const db = admin.firestore();
  const ref = db.collection("members").doc(String(uid));
  const snap = await ref.get();
  const m = snap.exists ? (snap.data() || {}) : {};

  // Order matters. Revoke first: if a later step fails, the worst outcome is a
  // locked-out account whose doc still exists (recoverable). The reverse order
  // risks a live account with no member doc — which the rules read as fully
  // approved, i.e. exactly the hole this function exists to close.
  let hadAuthAccount = true;
  try {
    await admin.auth().setCustomUserClaims(String(uid), { approved: false, admin: false });
    await admin.auth().updateUser(String(uid), { disabled: true });
    await admin.auth().revokeRefreshTokens(String(uid));
  } catch (err) {
    // Doc-only members (added manually, never registered) have no Auth account.
    if (err.code !== "auth/user-not-found") {
      throw new HttpsError("internal", err.message || "Could not revoke the member's access.");
    }
    hadAuthAccount = false;
  }

  await Promise.all([
    ref.delete(),
    db.collection("directory").doc(String(uid)).delete().catch(() => {}),
    // Drop the registration record too, so the Applications queue doesn't keep
    // listing an approved application for someone who no longer exists.
    db.collection("applications").doc(String(uid)).delete().catch(() => {}),
  ]);

  // Irreversible, so it goes last: frees the email address for re-registration.
  // A failure here still leaves them disabled + claim-revoked, i.e. locked out.
  if (hadAuthAccount) {
    await admin.auth().deleteUser(String(uid)).catch((err) => {
      console.warn("deleteMember: could not remove the Auth account:", err);
    });
  }

  await writeAudit(db, request, "member_deleted", { uid: String(uid), name: m.name });
  return { success: true };
});

/**
 * Restore an archived member to the active team (admin only). Re-grants the
 * `approved` claim but deliberately NOT `admin` — re-promotion must go through
 * the explicit promoteToAdmin flow. Re-creates their directory entry.
 */
exports.restoreMember = onCall(async (request) => {
  await requireAdmin(request, "Only administrators can restore members.");
  const { uid } = request.data || {};
  if (!uid) {
    throw new HttpsError("invalid-argument", "uid is required.");
  }
  // Restoring is something done TO a former member by someone else. An active
  // admin has nothing to restore, and an archived one must not be able to
  // reinstate themselves (requireAdmin already refuses them; this is the
  // belt-and-braces mirror of archiveMember's own self-guard).
  if (String(uid) === request.auth.uid) {
    throw new HttpsError("failed-precondition", "You cannot restore your own account.");
  }

  const db = admin.firestore();
  const ref = db.collection("members").doc(String(uid));
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError("not-found", "Member not found.");
  }
  const m = snap.data() || {};

  await Promise.all([
    ref.set({ status: "active", archivedAt: admin.firestore.FieldValue.delete() }, { merge: true }),
    db.collection("directory").doc(String(uid)).set({
      id: String(uid),
      name: m.name || "",
      role: m.role || "Member",
      department: m.department || "General",
    }),
  ]);
  try {
    await admin.auth().setCustomUserClaims(String(uid), { approved: true, admin: false });
    // Re-enable the sign-in that archiveMember disabled.
    await admin.auth().updateUser(String(uid), { disabled: false });
  } catch (err) {
    if (err.code !== "auth/user-not-found") {
      throw new HttpsError("internal", err.message || "Could not restore the member's access.");
    }
  }

  await writeAudit(db, request, "member_restored", { uid: String(uid), name: m.name });
  return { success: true };
});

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

/** The SU group's post of an event: its button shows how many are going. */
async function refreshEventPost(db, eventId) {
  if (!tgActions.ID_RE.test(String(eventId || ""))) return;
  const [ev, rec] = await Promise.all([db.collection("events").doc(String(eventId)).get(), db.collection("tgMessages").doc(`event_${eventId}`).get()]);
  const group = rec.exists ? rec.data().group : null;
  if (!ev.exists || !group) return;
  const e = { id: ev.id, ...ev.data() };
  const markup = tgActions.isRsvpOpen(e, tashkentToday()) ? bot.rsvpCountKeyboard(e, (e.going || []).length) : { inline_keyboard: [] };
  await tgCall("editMessageReplyMarkup", { chat_id: group.c, message_id: group.m, reply_markup: markup });
}

/** A cancelled event: every announcement of it says so, and loses its button. */
async function markEventCancelled(db, event) {
  const ref = db.collection("tgMessages").doc(`event_${event.id}`);
  const snap = await ref.get();
  if (!snap.exists) return;
  const { msgs = [], group } = snap.data();
  await Promise.all([...msgs, ...(group ? [group] : [])].map((x) => {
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
  const member = snap ? { id: snap.id, ...snap.data() } : null;
  const userRecord = member ? await admin.auth().getUser(String(member.uid || member.id)).catch(() => null) : null;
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

async function handleTelegramPress(db, cq) {
  const answer = (text) => tgCall("answerCallbackQuery", { callback_query_id: cq.id, text });
  const parsed = tgActions.parseCallbackData(cq.data) || bot.parseBotCallback(cq.data);
  if (!parsed) return answer("Sorry, that button isn't supported.");
  const fromId = cq.from && cq.from.id;
  if (!fromId) return answer(tgActions.REFUSAL_REPLY["not-linked"]);

  const ctx = await linkedMember(db, fromId);
  if (ctx.refusal) return answer(tgActions.REFUSAL_REPLY[ctx.refusal]);
  const member = ctx.member;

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
  if (parsed.action === "briefOff") {
    await db.collection("members").doc(member.id).update({ morningBrief: false });
    await answer("🔕 OK — no more morning messages. Send /morning on to get them back.");
    return dropPressedButton(cq);
  }

  const ref = db.collection(parsed.action === "rsvp" ? "events" : "projects").doc(parsed.id);
  // Decide and write in one transaction, so a toggle reads the current list.
  const { decision, item } = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const it = snap.exists ? { id: snap.id, ...snap.data() } : null;
    const d = tgActions.decidePress({ action: parsed.action, item: it, memberId: member.id, todayStr: tashkentToday() });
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
    const text = `🙋 <b>${escapeHtml(member.name || "A member")}</b> joined project <b>${escapeHtml(item.title || "a project")}</b>`
      + tgDashboardFooter(`/app/projects/${encodeURIComponent(parsed.id)}`);
    await Promise.all([...ids].map(async (id) => {
      const ms = await db.collection("members").doc(String(id)).get();
      if (ms.exists && !isArchivedMember(ms.data()) && ms.data().telegramChatId) await deliver(db, String(id), ms.data(), text, null, { key: `join_${parsed.id}_${member.id}` });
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
    const d = tgActions.decideTaskDone({ task, project, memberId: member.id });
    if (!d.done) return d;
    tx.update(taskRef, { status: "done" });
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
    const decision = tgActions.decideActionDone({ action, meeting: mSnap && mSnap.exists ? mSnap.data() : null, memberId: member.id });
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
    const d = bot.decideApproval({ col: parsed.col, item: it, approve: parsed.approve, memberId: member.id, isAdmin });
    if (d.status) tx.update(ref, { status: d.status });
    return { decision: d, item: it };
  });
  await answer(decision.reply);
  const route = itemRoute(parsed.col, parsed.id);
  if (!decision.status) {
    if (item && String(item.status || "").toLowerCase() !== "proposed") await settleButtons(cq, "Already decided · Open", route);
    return;
  }
  const myLang = i18n.langOf(member);
  await settleButtons(cq, i18n.t(myLang, parsed.approve ? "set.approved" : "set.declined"), route, myLang);
  // Everyone else who got this proposal with buttons sees the decision too.
  const by = String(member.name || "").split(/\s+/)[0] || "—";
  await settleMsgs(db, `approval_${parsed.col}_${parsed.id}`, (l) => i18n.t(l, parsed.approve ? "set.approvedBy" : "set.declinedBy", { name: by }), route).catch(() => {});
  if (parsed.approve && parsed.col === "events") await announceEventOnce(db, parsed.id, member.id, isAdmin).catch((e) => console.warn("announce:", e));
  if (parsed.approve && parsed.col === "announcements") await postAnnouncementToGroupOnce(db, parsed.id, member.id, isAdmin).catch((e) => console.warn("group post:", e));
  if (item.proposedBy && item.proposedBy !== member.id) {
    const ps = await db.collection("members").doc(String(item.proposedBy)).get();
    const p = ps.exists ? ps.data() : null;
    if (p && !isArchivedMember(p) && p.telegramChatId) {
      await deliver(db, String(item.proposedBy), p, bot.approvalResultText({ col: parsed.col, item, approved: parsed.approve, deciderName: member.name, siteUrl: SITE_URL, route }), null, { key: `${parsed.col}_${parsed.id}:decided` });
    }
  }
}

/** ✅ I'm here — adds the presser to the meeting's `present` list (bot.decideCheckIn). */
async function handleCheckInPress(db, cq, parsed, member, answer) {
  const ref = db.collection("meetings").doc(parsed.id);
  const decision = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const meeting = snap.exists ? { id: snap.id, ...snap.data() } : null;
    const d = bot.decideCheckIn({ meeting, memberId: member.id, nowMs: Date.now() });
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
    if (err && (err.code === 6 || /already exists/i.test(String(err.message)))) return `You've already thanked ${escapeHtml(to.name || "them")} today 🙂`;
    throw err;
  }
  if (to.telegramChatId && !isArchivedMember(to) && bot.wants(to, "social")) {
    await deliver(db, to.id, to, social.kudosText(k.data, i18n.langOf(to)) + tgDashboardFooter("/app/profile"), null, { key: `kudos_${k.id}` });
  }
  return `🙏 Thanks sent to <b>${escapeHtml(to.name || "your teammate")}</b>!`;
}

/** "Which Ali?" — a button from /thanks with several matches. */
async function handleThanksPick(db, cq, parsed, member, answer) {
  const pendingRef = db.collection("botState").doc(`thanks-${member.id}`);
  const pending = (await pendingRef.get()).data();
  if (!pending || Date.now() - (pending.at || 0) > 10 * 60e3 || !(pending.candidates || []).includes(parsed.id)) {
    return answer("That choice has expired — send /thanks again.");
  }
  const toSnap = await db.collection("members").doc(parsed.id).get();
  const to = toSnap.exists ? { id: toSnap.id, ...toSnap.data() } : null;
  if (!to || isArchivedMember(to) || to.id === member.id) return answer("That person isn't on the team any more.");
  await pendingRef.delete().catch(() => {});
  const text = await createThanks(db, member, to, pending.message);
  await answer(text.replace(/<[^>]+>/g, ""));
  await settleButtons(cq, null);
}

async function handleIdea(db, member, args, reply) {
  if (!args) return reply("Write your idea after the command, e.g.\n<code>/idea Free tea in the library during exams</code>");
  // Every idea pings the admins, so at most one a minute per member.
  const rateRef = db.collection("botState").doc(`idea-${member.id}`);
  const last = ((await rateRef.get()).data() || {}).at || 0;
  if (Date.now() - last < 60e3) return reply("One idea a minute, please — try again shortly 🙂");
  await rateRef.set({ at: Date.now() });
  const s = bot.ideaSuggestion(member, args, Date.now());
  await db.collection("suggestions").doc(s.id).set(s);
  await tgToAdmins(db, `💡 <b>New suggestion:</b> ${escapeHtml(s.title)}\n“${escapeHtml(s.message.slice(0, 300))}”\n✍️ ${escapeHtml(member.name || "A member")} (via Telegram)`
    + tgDashboardFooter("/app/suggestions"), member.id);
  return reply("💡 Thanks! Your idea is with the admins — you'll find it under Suggestions in the dashboard.");
}

async function handleThanks(db, member, args, reply) {
  if (!args) return reply("Who would you like to thank? e.g.\n<code>/thanks @username for the posters</code>\nor <code>/thanks Aziza for the posters</code>");
  const all = (await db.collection("members").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const { candidates, message } = bot.findThanksTarget(all, args, member.id);
  if (!candidates.length) return reply("I couldn't find that person. Use the @username from their profile, or their full name.");
  if (candidates.length === 1) return reply(await createThanks(db, member, candidates[0], message));
  await db.collection("botState").doc(`thanks-${member.id}`).set({ message, candidates: candidates.map((c) => c.id), at: Date.now() });
  return reply("Which one did you mean?", tgActions.keyboard(bot.thanksPickButtons(candidates)));
}

/** A reply to one of the bot's chat notifications → a message in that chat. */
async function handleChatReply(db, msg, ctx, reply) {
  const mapSnap = await db.collection("tgReplies").doc(`${msg.chat.id}_${msg.reply_to_message.message_id}`).get();
  if (!mapSnap.exists) return reply(bot.CHAT_REPLY_REFUSAL.unknown);
  const entry = mapSnap.data();
  const itemSnap = chat.CHAT_KINDS.has(entry.kind) && tgActions.ID_RE.test(String(entry.id || ""))
    ? await db.collection(entry.kind).doc(String(entry.id)).get() : null;
  const item = itemSnap && itemSnap.exists ? itemSnap.data() : null;
  const denial = bot.chatReplyDenial({ mapEntry: entry, kind: entry.kind, item, member: ctx.member, isAdmin: ctx.isAdmin, now: Date.now() });
  if (denial) return reply(bot.CHAT_REPLY_REFUSAL[denial]);
  const text = String(msg.text || "").trim();
  if (!text) return reply("Only text replies can be posted from here — send photos and polls in the dashboard.");
  const msgRef = db.collection(entry.kind).doc(String(entry.id)).collection("messages").doc();
  await msgRef.set({ ...bot.chatReplyMessage(ctx.member, text), createdAt: FieldValue.serverTimestamp() });
  await notifyChatMessage(db, entry.kind, String(entry.id), msgRef.id, ctx.member.id).catch((e) => console.warn("chat notify:", e));
  return reply(`💬 Sent to <b>${escapeHtml(item.title || item.name || "the chat")}</b>.`,
    { inline_keyboard: [[{ text: "💬 Open chat", url: `${SITE_URL}${chat.chatRoute(entry.kind, entry.id)}` }]] });
}

// setMyCommands once per bot-command version (the "/" menu in Telegram).
const BOT_COMMANDS_VERSION = 4;
let botCommandsChecked = false;
async function ensureBotCommands(db) {
  if (botCommandsChecked) return;
  botCommandsChecked = true;
  const ref = db.collection("botState").doc("botCommands");
  if (((await ref.get()).data() || {}).version === BOT_COMMANDS_VERSION) return;
  const ok = await tgCall("setMyCommands", { commands: bot.BOT_COMMANDS });
  // The button left of the message box opens the dashboard as a Mini App.
  const menu = await tgCall("setChatMenuButton", { menu_button: { type: "web_app", text: "Dashboard", web_app: { url: `${SITE_URL}/tg` } } });
  if (ok && menu) await ref.set({ version: BOT_COMMANDS_VERSION });
}

/** The user guide as a document (Telegram fetches it from the website), or its link. */
async function sendGuide(chatId) {
  const url = `${SITE_URL}${bot.GUIDE_PATH}`;
  const ok = await tgCall("sendDocument", { chat_id: chatId, document: url, caption: "📘 SU Dashboard Guide: every screen, step by step." });
  if (!ok) await tgSend(chatId, `📘 <b>SU Dashboard Guide</b>\n${url}`);
}

/** Everything a member sends the bot privately, other than /start and /stop. */
async function handlePrivateMessage(db, msg) {
  const reply = (t, markup) => tgSend(msg.chat.id, t, markup);
  await ensureBotCommands(db).catch(() => {});
  const cmd = bot.parseCommand(msg.text);
  if (cmd && cmd.cmd === "help") return reply(bot.HELP_TEXT, { inline_keyboard: [[bot.dashboardButton(SITE_URL)]] });
  // The guide is the public PDF the website serves: anyone may ask for it.
  if (cmd && cmd.cmd === "guide") return sendGuide(msg.chat.id);
  const replyTo = msg.reply_to_message && msg.reply_to_message.message_id;
  if (!cmd && !replyTo) return reply("👋 To answer in a chat, <b>reply</b> to one of my chat notifications. Send /help for everything I can do.");
  const ctx = await linkedMember(db, (msg.from && msg.from.id) || msg.chat.id);
  if (ctx.refusal) return reply(tgActions.REFUSAL_REPLY[ctx.refusal]);
  const lang = i18n.langOf(ctx.member);
  const replyL = (t, markup) => tgSend(msg.chat.id, t, markup, lang);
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
    return reply(on ? "☀️ You'll get a short morning message at 8:00 whenever something is due or on. /morning off stops it." : "🔕 No more morning messages. /morning on brings them back.");
  }
  if (cmd) return reply(bot.HELP_TEXT);
  return handleChatReply(db, msg, ctx, reply);
}

/**
 * In a group: only /linkgroup and /unlinkgroup, and only from an admin (by
 * claim) whose Telegram is linked. Everything else is ignored — the bot never
 * chats in groups.
 */
async function handleGroupMessage(db, msg) {
  const cmd = bot.parseCommand(msg.text);
  if (!cmd || !["linkgroup", "unlinkgroup"].includes(cmd.cmd)) return;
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
  await tgSend(msg.chat.id, "✅ Linked! New events and announcements from the Student Union dashboard will be posted here. Admins can change this in the dashboard → Settings → Telegram group.");
}

/** The linked SU group's chat id, if that kind of post is switched on. */
async function groupTargetFor(db, kind) {
  const [s, st] = await Promise.all([db.collection("settings").doc("telegramGroup").get(), db.collection("botState").doc("telegramGroup").get()]);
  return bot.groupTarget(s.data(), st.data(), kind);
}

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
  const ids = chat.chatMemberIds(kind, item, emailToId).filter((x) => x !== uid && /^[A-Za-z0-9_-]{1,128}$/.test(x));
  if (ids.length === 0) return { notified: 0 };
  const memberSnaps = await db.getAll(...ids.map((x) => db.collection("members").doc(x)));
  const seenSnaps = await db.getAll(...ids.map((x) => db.collection("notificationState").doc(x)));
  const notifyRef = db.collection("chatNotify").doc(`${kind}_${id}`); // server-only (rules deny all)
  const lastNotified = (await notifyRef.get()).data() || {};
  const key = `${kind}_${id}`;
  const mentions = new Set(Array.isArray(message.mentions) ? message.mentions : []);

  const recipients = [];
  ids.forEach((rid, i) => {
    const member = memberSnaps[i].exists ? memberSnaps[i].data() : null;
    const seenAt = seenSnaps[i].exists ? Number(((seenSnaps[i].data() || {}).chatSeen || {})[key]) || 0 : 0;
    if (!mentions.has(rid) && !bot.wants(member, "chats")) return;
    if (chat.shouldNotify({ uid: rid, authorId: uid, member, mentioned: mentions.has(rid), lastNotifiedAt: lastNotified[rid], seenAt, now })) {
      recipients.push({ rid, member, mentioned: mentions.has(rid) });
    }
  });
  if (recipients.length === 0) return { notified: 0 };

  let sent = 0;
  const stamp = {};
  const replyMap = db.batch();
  await Promise.all(recipients.map(async ({ rid, member, mentioned }) => {
    const lang = i18n.langOf(member);
    const text = chat.chatNotifyText({
      kind, itemTitle: item.title || item.name, authorName: message.authorName,
      text: message.text, hasPhoto: !!message.photo, mentioned, lang,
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
            await tgSend(chatId, "This link has expired. Open the Student Union dashboard → your profile → <b>Connect Telegram</b> to get a fresh link.");
          } else if (linkSnap.exists) {
            const { uid, memberId } = linkSnap.data();
            const memberRef = db.collection("members").doc(String(memberId || uid));
            const memberSnap = await memberRef.get();
            // Escaped: the name is member-editable, and a stray & or < makes
            // Telegram reject the whole (parse_mode HTML) confirmation.
            await linkRef.delete().catch(() => {});
            if (!memberSnap.exists || isArchivedMember(memberSnap.data()) || isStubMember(memberSnap.data())) {
              // Never create a member doc from here: a stub doc with a chat id
              // would receive every members-only broadcast.
              await tgSend(chatId, "This link isn't for an active Student Union member, so nothing was connected.");
            } else {
              const name = escapeHtml(memberSnap.data().name || "there");
              await memberRef.update({ telegramChatId: String(chatId), telegramLinkedAt: new Date().toISOString() });
              await tgSend(chatId, `✅ Connected, <b>${name}</b>! You'll now receive Student Union notifications here. Send /guide for the user guide, /help for commands, /settings to choose what I send, /stop to unsubscribe.`, { inline_keyboard: [[bot.dashboardButton(SITE_URL)]] });
            }
          } else {
            await tgSend(chatId, "This link has expired. Open the Student Union dashboard → your profile → <b>Connect Telegram</b> to get a fresh link.");
          }
        } else {
          await tgSend(chatId, "👋 Welcome to the Student Union bot. To receive notifications, open the dashboard → your profile → <b>Connect Telegram</b>. Send /guide for the user guide.");
        }
      } else if (text.startsWith("/stop")) {
        const found = await db.collection("members").where("telegramChatId", "==", String(chatId)).get();
        const batch = db.batch();
        found.forEach((d) => batch.update(d.ref, { telegramChatId: admin.firestore.FieldValue.delete() }));
        await batch.commit().catch(() => {});
        await tgSend(chatId, "🔕 You've been unsubscribed from Student Union notifications. Re-connect anytime from your profile.");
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

  const who = escapeHtml(a.name || a.email || "Someone");
  const dept = a.department ? ` (${escapeHtml(a.department)})` : "";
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
  const isAdmin = request.auth.token.admin === true;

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
  }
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
    let msg = text;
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

      const sections = [
        `Hi ${escapeHtml(m.name) || "there"} 👋`,
        hasPersonal
          ? `Here's your week ahead at the Student Union.`
          : `Here's what's happening at the Student Union this week.`,
      ];
      if (myMeetings.length) {
        sections.push(`<b>Your meetings</b>\n` + tgList(myMeetings, (mt) => `${escapeHtml(mt.title)} — ${escapeHtml(mt.date)}${mt.startTime ? " " + escapeHtml(mt.startTime) : ""}`));
      }
      if (myDeadlines.length) {
        sections.push(`<b>Your project deadlines</b>\n` + tgList(myDeadlines, (p) => `${escapeHtml(p.title)} — due ${escapeHtml(p.dueDate)}`));
      }
      if (events.length) {
        sections.push(`<b>Upcoming events</b>\n` + tgList(events.slice(0, 6), (e) => `${escapeHtml(e.title)} — ${escapeHtml(e.date)}${e.location ? " · " + escapeHtml(e.location) : ""}`));
      }
      // Only pitch open work to members who have none of their own — someone
      // already loaded up doesn't need recruiting.
      if (!hasPersonal && unownedProjects.length) {
        sections.push(`<b>Projects looking for people</b>\n`
          + tgList(unownedProjects.slice(0, 5), (p) => `${escapeHtml(p.title)}${p.dueDate ? ` — due ${escapeHtml(p.dueDate)}` : ""}`)
          + `\n\nWant in? Tap Join below — or open the dashboard.`);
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
        .map((e) => tgActions.rsvpButton(e, { withTitle: true }));
      if (!hasPersonal) unownedProjects.slice(0, 3).forEach((p) => rows.push(tgActions.joinButton(p)));
      const ok = await tgSend(m.telegramChatId, sections.join("\n\n") + tgDashboardFooter("/app"), tgActions.keyboard(rows));
      if (ok) sent += 1;
    }));
    console.log(`weeklyDigest: messaged ${sent} member(s) on Telegram.`);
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
    const sent = held + await morning.sendMorningBriefs({ db, send: tgSend, siteUrl: SITE_URL });
    console.log(`morningBrief: sent ${sent} message(s).`);
  },
);
