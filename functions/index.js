const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const bcrypt = require("bcryptjs");

admin.initializeApp();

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
 * Register a new user:
 * - Validates credentials and profile data.
 * - Strips untrusted client-supplied fields (isAdmin, role, password, passwordHash).
 * - Stores hashed password in private users/{uid} collection.
 * - Stores clean profile in members/{uid} collection.
 * - Returns custom auth token for signInWithCustomToken.
 */
exports.registerUser = onCall(async (request) => {
  try {
    const data = request.data || {};
    const { email, password, name, username, ...profileData } = data;

    if (!email || !password || !name || !username) {
      throw new HttpsError("invalid-argument", "Email, username, name, and password are required.");
    }
    if (password.length < 6) {
      throw new HttpsError("invalid-argument", "Password must be at least 6 characters long.");
    }

    const db = admin.firestore();
    const nameClean = name.trim();
    const emailClean = email.trim();
    const emailLower = emailClean.toLowerCase();
    const usernameClean = username.trim();
    const usernameLower = usernameClean.toLowerCase();

    // Check existing email or username in members and applications collections
    const existingEmail = await db.collection("members").where("emailLowerCase", "==", emailLower).get();
    const existingUsername = await db.collection("members").where("usernameLowerCase", "==", usernameLower).get();
    const existingEmailDirect = await db.collection("members").where("email", "==", emailClean).get();
    const existingUsernameDirect = await db.collection("members").where("username", "==", usernameClean).get();
    const existingAppEmail = await db.collection("applications").where("emailLowerCase", "==", emailLower).get();
    const existingAppUsername = await db.collection("applications").where("usernameLowerCase", "==", usernameLower).get();

    if (!existingEmail.empty || !existingUsername.empty || !existingEmailDirect.empty || !existingUsernameDirect.empty || !existingAppEmail.empty || !existingAppUsername.empty) {
      throw new HttpsError("already-exists", "An account or application with this email or username already exists.");
    }

    // Generate unique UID
    const appRef = db.collection("applications").doc();
    const uid = appRef.id;

    // Strip untrusted or sensitive fields from profileData
    const {
      password: _p,
      passwordHash: _ph,
      confirmPassword: _cp,
      isAdmin: _isAdmin,
      role: _role,
      uid: _u,
      id: _id,
      ...safeProfileData
    } = profileData;

    const cleanMemberData = {
      ...safeProfileData,
      id: uid,
      uid: uid,
      name: nameClean,
      email: emailClean,
      emailLowerCase: emailLower,
      username: usernameClean,
      usernameLowerCase: usernameLower,
      role: safeProfileData.role || "Member",
      isAdmin: false,
      joinDate: safeProfileData.joinDate || new Date().toISOString().split("T")[0],
    };

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Write private user record
    await db.collection("users").doc(uid).set({
      email: emailLower,
      username: usernameLower,
      passwordHash: passwordHash,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Check if registering master admin account
    const isMasterAdmin = Boolean(emailLower === "admin@su.edu" || usernameLower === "admin");
    if (isMasterAdmin) {
      cleanMemberData.role = "Admin";
      cleanMemberData.isAdmin = true;
      await db.collection("members").doc(uid).set(cleanMemberData);
      const token = await admin.auth().createCustomToken(uid, { admin: true });
      return { token, user: cleanMemberData, status: "active" };
    } else {
      const applicationData = {
        ...cleanMemberData,
        status: "pending",
        date: new Date().toISOString().split("T")[0]
      };
      await appRef.set(applicationData);
      return { user: applicationData, status: "pending", message: "Your registration has been submitted to the Applications queue for review." };
    }
  } catch (err) {
    console.error("registerUser error:", err);
    if (err instanceof HttpsError) {
      throw err;
    }
    throw new HttpsError("internal", err.message || "An internal server error occurred during registration.");
  }
});

/**
 * Login user:
 * - Implements rate limiting / attempt counter.
 * - Looks up member by email or username.
 * - Verifies bcrypt password hash against private users/{uid} record.
 * - Returns identical generic error for invalid email/username vs wrong password.
 * - Mints custom auth token on success.
 */
exports.loginUser = onCall(async (request) => {
  try {
    const data = request.data || {};
    const { emailOrUsername, password } = data;

    if (!emailOrUsername || !password) {
      throw new HttpsError("invalid-argument", "Email/username and password are required.");
    }

    const inputClean = emailOrUsername.trim();
    const inputLower = inputClean.toLowerCase();
    const db = admin.firestore();

    // Rate Limiting Check.
    // Key the lock on (identifier + client IP) so an attacker cannot lock a
    // victim out of their own account simply by spamming failed logins for
    // their username from a different location.
    const rawReq = request.rawRequest || {};
    const forwarded = (rawReq.headers && (rawReq.headers["x-forwarded-for"] || rawReq.headers["X-Forwarded-For"])) || "";
    const clientIp = (typeof forwarded === "string" && forwarded.split(",")[0].trim()) || rawReq.ip || "unknown";
    const safeInput = inputLower.replace(/[^a-z0-9._@-]/g, "_");
    const safeIp = clientIp.replace(/[^a-zA-Z0-9]/g, "_");
    const attemptId = `${safeInput}__${safeIp}`.slice(0, 400);
    const attemptRef = db.collection("loginAttempts").doc(attemptId);
    const attemptDoc = await attemptRef.get();
    const now = Date.now();

    if (attemptDoc.exists) {
      const { count = 0, lockUntil = 0 } = attemptDoc.data();
      if (now < lockUntil) {
        const waitMinutes = Math.ceil((lockUntil - now) / 60000);
        throw new HttpsError("resource-exhausted", `Account temporarily locked due to too many failed login attempts. Please try again in ${waitMinutes} minute(s).`);
      }
    }

    const recordFailedAttempt = async () => {
      const currentCount = attemptDoc.exists ? (attemptDoc.data().count || 0) + 1 : 1;
      const lockUntil = currentCount >= 5 ? now + 15 * 60 * 1000 : 0; // Lock for 15 minutes after 5 failed attempts
      await attemptRef.set({ count: currentCount, lockUntil, lastAttempt: now }, { merge: true }).catch(() => {});
    };

    // Lookup member in members collection
    let memberDoc = null;
    let uid = null;

    let snap = await db.collection("members").where("email", "==", inputClean).limit(1).get();
    if (snap.empty) {
      snap = await db.collection("members").where("username", "==", inputClean).limit(1).get();
    }
    if (snap.empty) {
      snap = await db.collection("members").where("emailLowerCase", "==", inputLower).limit(1).get();
    }
    if (snap.empty) {
      snap = await db.collection("members").where("usernameLowerCase", "==", inputLower).limit(1).get();
    }
    if (snap.empty) {
      const allMembers = await db.collection("members").get();
      for (const d of allMembers.docs) {
        const m = d.data();
        if ((m.email && m.email.toLowerCase() === inputLower) || (m.username && m.username.toLowerCase() === inputLower)) {
          memberDoc = m;
          uid = d.id;
          break;
        }
      }
    } else {
      memberDoc = snap.docs[0].data();
      uid = snap.docs[0].id;
    }

    if (!uid || !memberDoc) {
      // Check if they exist in pending applications
      let appSnap = await db.collection("applications").where("emailLowerCase", "==", inputLower).limit(1).get();
      if (appSnap.empty) {
        appSnap = await db.collection("applications").where("usernameLowerCase", "==", inputLower).limit(1).get();
      }
      if (!appSnap.empty) {
        const appData = appSnap.docs[0].data();
        if (appData.status === "pending") {
          throw new HttpsError("permission-denied", "Your account registration is currently pending review by the Student Union Executive Board. You will be able to log in once your application is approved.");
        }
      }
      await recordFailedAttempt();
      throw new HttpsError("unauthenticated", "Invalid email/username or password.");
    }

    // Lookup private password hash
    const userDocRef = db.collection("users").doc(uid);
    const userDoc = await userDocRef.get();

    if (!userDoc.exists || !userDoc.data().passwordHash) {
      await recordFailedAttempt();
      throw new HttpsError("unauthenticated", "Invalid email/username or password.");
    }

    const { passwordHash } = userDoc.data();
    const isValid = await bcrypt.compare(password, passwordHash);

    if (!isValid) {
      await recordFailedAttempt();
      throw new HttpsError("unauthenticated", "Invalid email/username or password.");
    }

    // Reset attempt counter on success
    if (attemptDoc.exists) {
      await attemptRef.delete().catch(() => {});
    }

    // Mint Firebase Custom Auth Token with admin claim if applicable
    const isAdminUser = Boolean(
      memberDoc.isAdmin === true ||
      memberDoc.role === "Admin" ||
      memberDoc.email?.toLowerCase() === "admin@su.edu" ||
      memberDoc.username?.toLowerCase() === "admin"
    );
    const customClaims = isAdminUser ? { admin: true } : {};
    const token = await admin.auth().createCustomToken(uid, customClaims);

    return { token, user: memberDoc };
  } catch (err) {
    console.error("loginUser error:", err);
    if (err instanceof HttpsError) {
      throw err;
    }
    throw new HttpsError("internal", err.message || "An internal server error occurred during login.");
  }
});

/**
 * Promote an existing member to administrator:
 * - Requires caller to be an authenticated admin (verified custom claim).
 * - Sets { admin: true } custom claim on target UID via Admin SDK.
 * - Updates isAdmin: true on member document for UI consistency.
 */
exports.promoteToAdmin = onCall(async (request) => {
  try {
    if (!request.auth || !request.auth.token.admin) {
      throw new HttpsError("permission-denied", "Only administrators can promote members to admin.");
    }
    const { targetUid } = request.data || {};
    if (!targetUid) {
      throw new HttpsError("invalid-argument", "Target UID is required.");
    }

    const db = admin.firestore();
    await admin.auth().setCustomUserClaims(targetUid, { admin: true });
    
    await db.collection("members").doc(targetUid).update({ isAdmin: true }).catch((err) => {
      console.warn(`Could not update member doc isAdmin flag for ${targetUid}:`, err);
    });

    return { success: true, message: `User ${targetUid} promoted to admin.` };
  } catch (err) {
    console.error("promoteToAdmin error:", err);
    if (err instanceof HttpsError) {
      throw err;
    }
    throw new HttpsError("internal", err.message || "An internal server error occurred during promotion.");
  }
});

/**
 * Change account password:
 * - Requires caller to be authenticated.
 * - Hashes new password and stores in users/{uid}.
 */
exports.changePassword = onCall(async (request) => {
  try {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Must be logged in to change password.");
    }
    const { currentPassword, newPassword } = request.data || {};
    if (!newPassword || newPassword.length < 6) {
      throw new HttpsError("invalid-argument", "New password must be at least 6 characters long.");
    }

    const uid = request.auth.uid;
    const db = admin.firestore();
    const userDocRef = db.collection("users").doc(uid);
    const userDoc = await userDocRef.get();

    if (!userDoc.exists) {
      throw new HttpsError("not-found", "User account record not found.");
    }

    if (!currentPassword) {
      throw new HttpsError("invalid-argument", "Current password is required.");
    }
    const { passwordHash } = userDoc.data();
    const isValid = await bcrypt.compare(currentPassword, passwordHash);
    if (!isValid) {
      throw new HttpsError("unauthenticated", "Current password is incorrect.");
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPassword, salt);
    await userDocRef.update({ passwordHash: newHash, updatedAt: admin.firestore.FieldValue.serverTimestamp() });

    return { success: true, message: "Password updated successfully." };
  } catch (err) {
    console.error("changePassword error:", err);
    if (err instanceof HttpsError) {
      throw err;
    }
    throw new HttpsError("internal", err.message || "An internal server error occurred while changing password.");
  }
});
