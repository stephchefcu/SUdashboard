const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const nodemailer = require("nodemailer");
const crypto = require("crypto");

// A member with status 'archived' is a FORMER member: no notifications, no
// directory listing. (Access itself is revoked via claims in archiveMember.)
const isArchivedMember = (m) => ((m && m.status) || "") === "archived";

admin.initializeApp();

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

/** Send a Telegram message to a chat. No-op-safe: never throws to the caller. */
async function tgSend(chatId, text) {
  if (!chatId) return false;
  const token = TELEGRAM_BOT_TOKEN.value();
  if (!token) {
    console.warn("TELEGRAM_BOT_TOKEN not set; skipping Telegram message.");
    return false;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: sanitizeTgHtml(text), parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (!res.ok) console.warn("tgSend failed:", res.status, await res.text().catch(() => ""));
    return res.ok;
  } catch (err) {
    console.warn("tgSend error:", err);
    return false;
  }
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

async function sendEmail(to, subject, html) {
  if (!to) return;
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("SMTP not configured; skipping email to", to);
    return;
  }
  try {
    await transporter.sendMail({ from: process.env.MAIL_FROM || process.env.MAIL_USER, to, subject, html });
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
 * Runs on a schedule (rather than a Firestore trigger) because this project's
 * Firestore lives in a region where event-triggered functions aren't
 * available; a scheduled function runs in us-central1 and reaches Firestore
 * cross-region via the Admin SDK. It reconciles members added/edited/removed
 * via client writes (e.g. Team → Add Member).
 *
 * Cadence is every 5 minutes, not every minute: each run reads the whole
 * members + directory collections (≈2×N doc reads) regardless of whether
 * anything changed, so a 1-minute cadence costs ~2880×N reads/day — enough to
 * blow past the free tier for a modest org. Approvals don't wait on this poll
 * (approveMember mirrors the directory entry inline), so the only thing that
 * lags a few minutes is a name/role/department edit or a deletion — acceptable
 * for a picker. Lower the interval again if directory staleness ever bites.
 *
 * Note: uses a single batch (500-write limit); fine for this org's size.
 */
exports.syncDirectory = onSchedule("every 5 minutes", async () => {
  const db = admin.firestore();
  const [membersSnap, directorySnap] = await Promise.all([
    db.collection("members").get(),
    db.collection("directory").get(),
  ]);

  // Index existing directory entries so we only write the ones that actually
  // changed. This runs on a schedule, so unconditionally rewriting every doc
  // would be pure churn (and write cost) that scales with the member count.
  const existing = new Map();
  directorySnap.forEach((d) => existing.set(d.id, d.data() || {}));

  const memberIds = new Set();
  const batch = db.batch();
  let writes = 0;

  membersSnap.forEach((docSnap) => {
    const m = docSnap.data() || {};
    // Former members are dropped from the public directory: by not adding them
    // to memberIds, the deletion pass below removes any stale entry they had.
    if (isArchivedMember(m)) return;
    memberIds.add(docSnap.id);
    const entry = {
      id: docSnap.id,
      name: m.name || "",
      role: m.role || "Member",
      department: m.department || "General",
    };
    const prev = existing.get(docSnap.id);
    if (!prev || prev.name !== entry.name || prev.role !== entry.role || prev.department !== entry.department) {
      batch.set(db.collection("directory").doc(docSnap.id), entry);
      writes += 1;
    }
  });

  // Remove directory entries whose member no longer exists.
  directorySnap.forEach((docSnap) => {
    if (!memberIds.has(docSnap.id)) {
      batch.delete(docSnap.ref);
      writes += 1;
    }
  });

  // Idle runs (nothing changed) do no writes at all — just the two reads.
  if (writes > 0) {
    await batch.commit();
    console.log(`syncDirectory: reconciled ${writes} change(s) across ${membersSnap.size} member(s).`);
  }
});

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
 * Approve a pending applicant (admin only):
 * - Creates/updates the member profile from admin-provided data.
 * - Grants access by setting the `approved` custom claim (and `admin` if the
 *   assigned role is Admin).
 * - Marks the application approved.
 * Authentication itself is handled by Firebase Auth; this function only manages
 * authorization (claims) and the member profile.
 */
exports.approveMember = onCall({ secrets: [SMTP_PASSWORD, TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth || !request.auth.token.admin) {
    throw new HttpsError("permission-denied", "Only administrators can approve members.");
  }
  const { uid, memberData } = request.data || {};
  if (!uid || !memberData || typeof memberData !== "object") {
    throw new HttpsError("invalid-argument", "uid and memberData are required.");
  }

  const db = admin.firestore();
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
  await Promise.allSettled([
    sendEmail(
      memberData.email,
      "You're approved — welcome to the Student Union Team 🎉",
      emailShell({
        heading: `Welcome, ${escapeHtml(memberData.name) || "there"}! 🎉`,
        bodyHtml: `<p style="margin:0 0 12px;">Good news — your registration has been <strong>approved</strong> and your account is now active.</p>`
          + `<p style="margin:0 0 12px;">Sign in with your email <strong>${escapeHtml(memberData.email)}</strong> and the password you chose when registering.</p>`
          + `<p style="margin:0;">Tip: once you're in, open your profile and <strong>Connect Telegram</strong> to get instant notifications.</p>`,
        ctaText: "Sign in to the dashboard",
        ctaUrl: SITE_URL,
      }),
    ),
    chatId
      ? tgSend(chatId, `🎉 <b>Approved!</b> Hi ${escapeHtml(memberData.name) || "there"}, your Student Union account is now active. Sign in with your email and password.`)
      : Promise.resolve(),
  ]);

  await writeAudit(db, request, "member_approved", { uid, name: memberData.name, details: `role: ${role}` });
  return { success: true, message: `Member ${uid} approved.` };
});

/**
 * Reject a pending application (admin only): records the decision + an optional
 * reason. By policy, email is reserved for approvals only, so no email is sent
 * here — the applicant sees the outcome reflected in the dashboard.
 */
exports.rejectApplication = onCall(async (request) => {
  if (!request.auth || !request.auth.token.admin) {
    throw new HttpsError("permission-denied", "Only administrators can reject applications.");
  }
  const { uid, reason } = request.data || {};
  if (!uid) {
    throw new HttpsError("invalid-argument", "uid is required.");
  }

  const db = admin.firestore();
  await db.collection("applications").doc(uid)
    .set({ status: "rejected", rejectionReason: reason || "" }, { merge: true });

  await writeAudit(db, request, "application_rejected", { uid, details: reason || "" });
  return { success: true };
});

/**
 * Promote an existing member to administrator (admin only):
 * - Sets { admin: true, approved: true } custom claims on the target user.
 * - Updates isAdmin on the member document for UI consistency.
 */
exports.promoteToAdmin = onCall(async (request) => {
  if (!request.auth || !request.auth.token.admin) {
    throw new HttpsError("permission-denied", "Only administrators can promote members to admin.");
  }
  const { targetUid } = request.data || {};
  if (!targetUid) {
    throw new HttpsError("invalid-argument", "Target UID is required.");
  }

  const db = admin.firestore();
  await admin.auth().setCustomUserClaims(targetUid, { admin: true, approved: true });
  await db.collection("members").doc(targetUid).update({ isAdmin: true }).catch((err) => {
    console.warn(`Could not update member doc isAdmin flag for ${targetUid}:`, err);
  });

  await writeAudit(db, request, "member_promoted_to_admin", { uid: targetUid });
  return { success: true, message: `User ${targetUid} promoted to admin.` };
});

/**
 * Change a member's email (admin only). Email is the Firebase Auth sign-in
 * identity, so this updates Auth AND the member document together to keep them
 * in sync — something the client can't do (it can only write the doc). Tolerates
 * manually-added members that have no Auth account by updating just their doc.
 */
exports.changeMemberEmail = onCall(async (request) => {
  if (!request.auth || !request.auth.token.admin) {
    throw new HttpsError("permission-denied", "Only administrators can change a member's email.");
  }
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
  if (!request.auth || !request.auth.token.admin) {
    throw new HttpsError("permission-denied", "Only administrators can archive members.");
  }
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
  if (!request.auth || !request.auth.token.admin) {
    throw new HttpsError("permission-denied", "Only administrators can delete members.");
  }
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
  if (!request.auth || !request.auth.token.admin) {
    throw new HttpsError("permission-denied", "Only administrators can restore members.");
  }
  const { uid } = request.data || {};
  if (!uid) {
    throw new HttpsError("invalid-argument", "uid is required.");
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
exports.telegramLinkCode = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "You must be signed in to link Telegram.");
  }
  const uid = request.auth.uid;
  // Cryptographically random, single-use, and expired by the webhook after
  // 15 minutes (see TELEGRAM_LINK_TTL_MS).
  const code = `su${crypto.randomBytes(12).toString("base64url")}`;
  const db = admin.firestore();
  await db.collection("telegramLinks").doc(code).set({
    uid,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  return { code };
});

/**
 * Telegram webhook. Handles /start <code> (link), /stop (unsubscribe) and plain
 * messages. Verifies the secret header so only Telegram can call it.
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
      const msg = req.body && req.body.message;
      const chatId = msg && msg.chat && msg.chat.id;
      const text = (msg && msg.text) || "";
      if (!chatId) { res.status(200).send("ok"); return; }

      const db = admin.firestore();

      if (text.startsWith("/start")) {
        const code = text.split(/\s+/)[1];
        if (code) {
          const linkRef = db.collection("telegramLinks").doc(code);
          const linkSnap = await linkRef.get();
          // Codes are single-use AND short-lived: a leaked/forwarded link can't
          // bind someone's account days later.
          const TELEGRAM_LINK_TTL_MS = 15 * 60 * 1000;
          const createdAt = linkSnap.exists ? linkSnap.data().createdAt : null;
          const ageMs = createdAt && createdAt.toMillis ? Date.now() - createdAt.toMillis() : 0;
          if (linkSnap.exists && ageMs > TELEGRAM_LINK_TTL_MS) {
            await linkRef.delete().catch(() => {});
            await tgSend(chatId, "This link has expired. Open the Student Union dashboard → your profile → <b>Connect Telegram</b> to get a fresh link.");
          } else if (linkSnap.exists) {
            const { uid } = linkSnap.data();
            const memberRef = db.collection("members").doc(uid);
            const memberSnap = await memberRef.get();
            const name = memberSnap.exists ? (memberSnap.data().name || "there") : "there";
            await memberRef.set({ telegramChatId: String(chatId), telegramLinkedAt: new Date().toISOString() }, { merge: true });
            await linkRef.delete().catch(() => {});
            await tgSend(chatId, `✅ Connected, <b>${name}</b>! You'll now receive Student Union notifications here. Send /stop to unsubscribe.`);
          } else {
            await tgSend(chatId, "This link has expired. Open the Student Union dashboard → your profile → <b>Connect Telegram</b> to get a fresh link.");
          }
        } else {
          await tgSend(chatId, "👋 Welcome to the Student Union bot. To receive notifications, open the dashboard → your profile → <b>Connect Telegram</b>.");
        }
      } else if (text.startsWith("/stop")) {
        const found = await db.collection("members").where("telegramChatId", "==", String(chatId)).get();
        const batch = db.batch();
        found.forEach((d) => batch.update(d.ref, { telegramChatId: admin.firestore.FieldValue.delete() }));
        await batch.commit().catch(() => {});
        await tgSend(chatId, "🔕 You've been unsubscribed from Student Union notifications. Re-connect anytime from your profile.");
      }
      res.status(200).send("ok");
    } catch (err) {
      console.warn("telegramWebhook error:", err);
      res.status(200).send("ok");
    }
  }
);

/**
 * Send a Telegram DM to a set of members. Called by the app whenever something
 * happens. Recipients are resolved to their linked chat ids; unlinked members
 * and the actor themselves are skipped.
 *   data: { text, recipientIds?: string[], audience?: 'admins' | 'all' }
 */
/**
 * Announce a brand-new registration to admins via Telegram. Called by the client
 * during sign-up while the applicant is still (briefly) authenticated but NOT yet
 * approved — hence it can't use notifyTelegram (which requires an approved
 * account). Safe to allow an unapproved caller: it only sends a fixed-format
 * message about the CALLER'S OWN pending application (looked up server-side), so
 * it can't be used to send arbitrary content to members.
 */
exports.notifyNewRegistration = onCall({ secrets: [TELEGRAM_BOT_TOKEN] }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }
  const db = admin.firestore();
  const appSnap = await db.collection("applications").doc(request.auth.uid).get();
  if (!appSnap.exists) return { sent: 0 };
  const a = appSnap.data() || {};
  if (a.status !== "pending") return { sent: 0 };

  const who = escapeHtml(a.name || a.email || "Someone");
  const dept = a.department ? ` (${escapeHtml(a.department)})` : "";
  const text = `📝 <b>New registration:</b> ${who}${dept} — awaiting review in Applications.`;

  const membersSnap = await db.collection("members").get();
  let sent = 0;
  await Promise.all(membersSnap.docs.map(async (d) => {
    const m = d.data() || {};
    if (isArchivedMember(m)) return;
    const isAdmin = m.isAdmin === true || m.role === "Admin";
    if (isAdmin && m.telegramChatId) {
      const ok = await tgSend(m.telegramChatId, text);
      if (ok) sent += 1;
    }
  }));
  return { sent };
});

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

  // A non-admin may only DM people actually involved in the item they touched —
  // not arbitrary members. Restrict their explicit recipients to that item's
  // participants (resolved server-side from the referenced doc), so the callable
  // can't be driven as a mass-DM spam tool. Without a valid reference the list is
  // dropped (they can still reach admins via `audience`). Admins are exempt.
  let requested = Array.isArray(recipientIds) ? recipientIds.filter(Boolean) : [];
  if (!isAdmin) {
    const allowed = await allowedRecipientsFor(db, context);
    requested = requested.filter((uid) => allowed.has(String(uid))).slice(0, NON_ADMIN_RECIPIENT_CAP);
  }
  const uids = new Set(requested);

  // Broadcasting to *everyone* is limited to admins; a non-admin's "all"
  // request is downgraded to admins-only (needed for normal CRUD notices).
  const effectiveAudience = (audience === "all" && !isAdmin) ? "admins" : audience;

  if (effectiveAudience === "all" || effectiveAudience === "admins") {
    const snap = await db.collection("members").get();
    snap.forEach((d) => {
      const m = d.data() || {};
      if (isArchivedMember(m)) return; // former members get no notices
      if (effectiveAudience === "all" || m.isAdmin === true || m.role === "Admin") uids.add(d.id);
    });
  }

  uids.delete(request.auth.uid); // don't notify the person who triggered it
  if (uids.size === 0) return { sent: 0 };

  // Resolve chat ids and send. Archived (former) members are skipped even when
  // explicitly listed as recipients.
  let sent = 0;
  await Promise.all([...uids].map(async (uid) => {
    const snap = await db.collection("members").doc(uid).get();
    if (!snap.exists || isArchivedMember(snap.data())) return;
    const chatId = snap.data().telegramChatId;
    if (chatId) {
      const ok = await tgSend(chatId, text);
      if (ok) sent += 1;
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
    const meetings = meetingsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((m) => inWeek(m.date, m.startTime));
    const events = eventsSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => inWeek(e.date, e.time));
    const projects = projectsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Telegram bullet list. Dynamic content is HTML-escaped because tgSend sends
    // with parse_mode "HTML"; only our own <b> tags survive sanitisation.
    const tgList = (items, render) => items.map((it) => `• ${render(it)}`).join("\n");

    let sent = 0;
    await Promise.allSettled(members.map(async (m) => {
      if (!m.telegramChatId || isArchivedMember(m)) return;
      const ids = [m.id, m.uid].filter(Boolean);
      const myMeetings = meetings.filter((mt) => ids.includes(mt.organizer) ||
        (Array.isArray(mt.attendees) && mt.attendees.some((a) => ids.includes(a))));
      const myDeadlines = projects.filter((p) => inWeek(p.dueDate) &&
        !["archived", "done"].includes((p.status || "").toLowerCase()) &&
        Array.isArray(p.assignedMembers) && p.assignedMembers.some((a) => ids.includes(a)));

      // Only message members who have something of their OWN this week (a meeting
      // or a deadline). Community events are still listed for context below, but
      // don't by themselves trigger a digest to everyone.
      if (myMeetings.length === 0 && myDeadlines.length === 0) return;

      const sections = [
        `Hi ${escapeHtml(m.name) || "there"} 👋`,
        `Here's your week ahead at the Student Union.`,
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
      sections.push(`Open the dashboard: ${SITE_URL}`);

      const ok = await tgSend(m.telegramChatId, sections.join("\n\n"));
      if (ok) sent += 1;
    }));
    console.log(`weeklyDigest: messaged ${sent} member(s) on Telegram.`);
  },
);

/**
 * Meeting reminders — runs hourly. DMs each linked attendee (and the organizer)
 * a Telegram reminder ~24h before a meeting, exactly once (deduped by stamping
 * `reminder24hSentAt` on the meeting doc). Unlinked members are skipped.
 */
exports.sendReminders = onSchedule(
  { schedule: "every 60 minutes", secrets: [TELEGRAM_BOT_TOKEN] },
  async () => {
    const db = admin.firestore();
    const now = Date.now();
    const in24h = now + 24 * 3600 * 1000;
    const snap = await db.collection("meetings").get();

    let sent = 0;
    for (const docSnap of snap.docs) {
      const m = docSnap.data() || {};
      if (m.reminder24hSentAt) continue;
      if ((m.status || "").toLowerCase() === "completed") continue;
      const t = tashkentTime(m.date, m.startTime);
      if (isNaN(t) || t < now || t > in24h) continue;

      const recipientIds = new Set([...(Array.isArray(m.attendees) ? m.attendees : []), m.organizer].filter(Boolean));
      const text = `⏰ <b>Reminder:</b> "${escapeHtml(m.title)}" is on ${escapeHtml(m.date)}${m.startTime ? " at " + escapeHtml(m.startTime) : ""}${m.location ? " · " + escapeHtml(m.location) : ""}.`;

      await Promise.all([...recipientIds].map(async (id) => {
        const ms = await db.collection("members").doc(String(id)).get();
        if (!ms.exists || isArchivedMember(ms.data())) return;
        const chatId = ms.data().telegramChatId;
        if (chatId) {
          const ok = await tgSend(chatId, text);
          if (ok) sent += 1;
        }
      }));

      // Stamp so the next hourly run doesn't re-send.
      await docSnap.ref.set({ reminder24hSentAt: new Date().toISOString() }, { merge: true }).catch(() => {});
    }
    console.log(`sendReminders: sent ${sent} reminder DM(s).`);
  },
);
