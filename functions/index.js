const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");

admin.initializeApp();

/** Escape user-provided text before embedding it in an HTML email. */
function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

/**
 * Queue an email by writing to the `mail` collection, which the Firebase
 * "Trigger Email" extension delivers (once installed with an SMTP/SendGrid
 * connection). No-op-safe: if there's no recipient or the write fails, it just
 * logs — it must never break the calling operation.
 */
async function queueEmail(db, to, message) {
  if (!to) return;
  try {
    await db.collection("mail").add({ to: [to], message });
  } catch (err) {
    console.warn("queueEmail failed:", err);
  }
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
 * cross-region via the Admin SDK. A directory picker tolerates minutes of lag.
 *
 * Note: uses a single batch (500-write limit); fine for this org's size.
 */
exports.syncDirectory = onSchedule("every 30 minutes", async () => {
  const db = admin.firestore();
  const [membersSnap, directorySnap] = await Promise.all([
    db.collection("members").get(),
    db.collection("directory").get(),
  ]);

  const memberIds = new Set();
  const batch = db.batch();

  membersSnap.forEach((docSnap) => {
    const m = docSnap.data() || {};
    memberIds.add(docSnap.id);
    batch.set(db.collection("directory").doc(docSnap.id), {
      id: docSnap.id,
      name: m.name || "",
      role: m.role || "Member",
      department: m.department || "General",
    });
  });

  // Remove directory entries whose member no longer exists.
  directorySnap.forEach((docSnap) => {
    if (!memberIds.has(docSnap.id)) {
      batch.delete(docSnap.ref);
    }
  });

  await batch.commit();
  console.log(`syncDirectory: synced ${membersSnap.size} member(s) into directory.`);
});

/**
 * Auto-archive projects that have been "done" for at least an hour.
 * Runs server-side on a schedule instead of a client-side setInterval, so it
 * happens exactly once per hour regardless of how many browsers are open.
 */
exports.archiveCompletedProjects = onSchedule("every 60 minutes", async () => {
  const db = admin.firestore();
  const cutoff = Date.now() - 3600000; // 1 hour ago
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
exports.approveMember = onCall(async (request) => {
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

  await db.collection("members").doc(uid).set(memberDoc, { merge: true });
  await admin.auth().setCustomUserClaims(uid, { approved: true, admin: isAdmin });
  await db.collection("applications").doc(uid).set({ status: "approved" }, { merge: true });

  // Queue an approval email (delivered by the Trigger Email extension, if
  // installed). Failure here must not fail the approval.
  await queueEmail(db, memberData.email, {
    subject: "Your Student Union account has been approved 🎉",
    html: `<p>Hi ${escapeHtml(memberData.name) || "there"},</p>`
      + `<p>Good news — your registration has been approved. You can now sign in to the `
      + `Student Union dashboard with your email and password.</p>`
      + `<p>— Student Union Team</p>`,
  });

  return { success: true, message: `Member ${uid} approved.` };
});

/**
 * Reject a pending application (admin only): records the decision + an optional
 * reason and emails the applicant.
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
  const appRef = db.collection("applications").doc(uid);
  const appSnap = await appRef.get();
  const appData = appSnap.exists ? appSnap.data() : {};

  await appRef.set({ status: "rejected", rejectionReason: reason || "" }, { merge: true });

  await queueEmail(db, appData.email, {
    subject: "Update on your Student Union application",
    html: `<p>Hi ${escapeHtml(appData.name) || "there"},</p>`
      + `<p>Thank you for your interest in the Student Union. After review, your application `
      + `was not approved at this time.</p>`
      + (reason ? `<p><strong>Note from the team:</strong> ${escapeHtml(reason)}</p>` : "")
      + `<p>— Student Union Team</p>`,
  });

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

  return { success: true, message: `User ${targetUid} promoted to admin.` };
});
