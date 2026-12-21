/**
 * Member lifecycle and admin callables: approve / reject applications, admins,
 * email changes, archive / restore / delete, and the public directory mirror.
 * Split out of index.js, which only re-exports the functions.
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { parseOwnerIds, adminTargetDenial } = require("./guards");
const directory = require("./directory");
const { SITE_URL, SMTP_PASSWORD, TELEGRAM_BOT_TOKEN, TELEGRAM_LINK_TTL_DELIVERED_MS, createTelegramLink, emailShell, escapeHtml, isArchivedMember, requireAdmin, requireOwner, sendEmail, settleMsgs, tgDashboardFooter, tgSend, writeAudit } = require("./shared");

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
 * Refuse when an admin may not change, archive or delete account `uid`: an
 * owner's, or another admin's unless the caller is an owner (guards.adminTargetDenial).
 * Whether the target is an admin comes from their Auth claims, read now; a
 * member with no Auth account isn't one.
 */
async function requireTargetAllowed(request, uid) {
  const user = await admin.auth().getUser(String(uid)).catch(() => null);
  const reason = adminTargetDenial({
    callerUid: request.auth.uid,
    owners: parseOwnerIds(process.env.OWNER_UIDS),
    targetUid: String(uid),
    targetIsAdmin: ((user && user.customClaims) || {}).admin === true,
  });
  if (reason) throw new HttpsError("permission-denied", reason);
}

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
  // A new sign-in email plus a password reset hands over the account (invariant 10).
  await requireTargetAllowed(request, uid);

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
  // It revokes their claims: the owner's never, another admin's only by an owner (invariant 10).
  await requireTargetAllowed(request, uid);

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
  // It revokes their claims: the owner's never, another admin's only by an owner (invariant 10).
  await requireTargetAllowed(request, uid);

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

// Helpers the other function modules use (the Cloud Functions themselves are on `exports`).
exports.approveApplicant = approveApplicant;
