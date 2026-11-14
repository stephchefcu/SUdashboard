import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  sendPasswordResetEmail,
  validatePassword,
  GoogleAuthProvider,
  signInWithPopup,
  getAdditionalUserInfo,
  linkWithCredential,
  signInWithCustomToken,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions, isFirebaseConfigured } from './config';

/**
 * Turn a failed PasswordValidationStatus into one human sentence naming exactly
 * what's missing, built from the LIVE policy rather than any hardcoded rule.
 */
function describePasswordFailure(status) {
  const opts = status?.passwordPolicy?.customStrengthOptions || {};
  const needs = [];
  if (status.meetsMinPasswordLength === false && opts.minPasswordLength) {
    needs.push(`be at least ${opts.minPasswordLength} characters long`);
  }
  if (status.meetsMaxPasswordLength === false && opts.maxPasswordLength) {
    needs.push(`be at most ${opts.maxPasswordLength} characters long`);
  }
  if (status.containsLowercaseLetter === false) needs.push('contain a lowercase letter');
  if (status.containsUppercaseLetter === false) needs.push('contain an uppercase letter');
  if (status.containsNumericCharacter === false) needs.push('contain a number');
  if (status.containsNonAlphanumericCharacter === false) needs.push('contain a special character');
  if (needs.length === 0) return 'Password does not meet the required strength.';
  const list = needs.length === 1
    ? needs[0]
    : `${needs.slice(0, -1).join(', ')} and ${needs[needs.length - 1]}`;
  return `Password must ${list}.`;
}

/**
 * Validate a password against the LIVE server policy (Firebase console →
 * Authentication → Password policy). Returns null when acceptable, else a
 * human message. This replaces a hardcoded client minimum: the console value is
 * the real enforcement point, and a local copy silently drifts out of sync — a
 * client minimum BELOW the server's makes a form accept a password Firebase then
 * refuses, with an error message that contradicts itself.
 *
 * Fails OPEN. If the policy can't be fetched (offline, or Firebase not
 * configured in local dev), returns null and lets the server be the judge —
 * registerAccount/changeAccountPassword already translate its rejection. Better
 * to submit and get a precise server error than to block a legitimate sign-up on
 * a flaky connection.
 */
export async function checkPasswordPolicy(password) {
  if (!isFirebaseConfigured || !auth) return null;
  try {
    const status = await validatePassword(auth, password || '');
    return status.isValid ? null : describePasswordFailure(status);
  } catch (err) {
    console.debug('Password policy check skipped:', err?.message || err);
    return null;
  }
}

/**
 * The live minimum password length, so a form can label itself accurately
 * ("Min 9 chars"). Returns null when it can't be determined — callers should
 * then omit the hint rather than print a guess that might be wrong.
 */
export async function getMinPasswordLength() {
  if (!isFirebaseConfigured || !auth) return null;
  try {
    // Validating an empty string is the supported way to read back the policy.
    const status = await validatePassword(auth, '');
    const n = status?.passwordPolicy?.customStrengthOptions?.minPasswordLength;
    return typeof n === 'number' ? n : null;
  } catch {
    return null;
  }
}

/**
 * Register a new account with Firebase Auth, then create a pending application.
 * The user is NOT granted access on sign-up: they are signed out immediately
 * and can only log in once an admin approves them (sets the `approved` claim).
 */
export async function registerAccount(data) {
  if (!isFirebaseConfigured || !auth || !db) {
    throw new Error('Firebase is not configured. Please add credentials in .env file.');
  }
  const { email, password } = data;
  let cred;
  try {
    cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') {
      throw new Error('An account with this email already exists.');
    }
    // 'weak-password' is the default length rejection; the second code is what
    // Firebase returns once a password policy is configured in the console.
    // Both must be translated, or the user sees a raw SDK message. Re-validate
    // to name the actual unmet requirement instead of guessing.
    if (err.code === 'auth/weak-password' || err.code === 'auth/password-does-not-meet-requirements') {
      throw new Error(await checkPasswordPolicy(password) || 'Password does not meet the required strength.');
    }
    throw new Error(err.message || 'Registration failed. Please try again.');
  }

  const uid = cred.user.uid;
  // Never persist secrets or client-claimed privilege into the application doc.
  const { password: _p, confirmPassword: _cp, isAdmin: _a, ...profile } = data;

  const applicationData = {
    ...profile,
    id: uid,
    uid,
    email: email.trim(),
    emailLowerCase: email.trim().toLowerCase(),
    status: 'pending',
    isAdmin: false,
    date: new Date().toISOString().split('T')[0],
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'applications', uid), applicationData);
    // Best-effort Telegram ping to admins about the new application. Done here
    // while the applicant is still (briefly) authenticated; the Cloud Function
    // only announces the caller's own pending application, so it's safe to allow
    // an unapproved account to call it. Never block or fail registration.
    if (functions) {
      try {
        await httpsCallable(functions, 'notifyNewRegistration')({});
      } catch (err) {
        console.debug('notifyNewRegistration skipped:', err?.message || err);
      }
    }
  } finally {
    // Access is granted only after approval, so end the session now.
    await signOut(auth).catch(() => {});
  }

  return {
    user: applicationData,
    status: 'pending',
    message: 'Your registration has been submitted to the Applications queue for review.',
  };
}

/**
 * Log in with email + password. Blocks sign-in until the account has been
 * approved (approved or admin custom claim).
 */
export async function loginAccount(email, password, pendingGoogle = null) {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase is not configured. Please add credentials in .env file.');
  }
  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  } catch (err) {
    // An archived (former) member's account is disabled — say so, rather than
    // implying they mistyped their password.
    if (err?.code === 'auth/user-disabled') {
      throw new Error('This account is no longer active. If you think this is a mistake, please contact the Student Union Executive Board.');
    }
    throw new Error('Invalid email or password.');
  }

  const tokenResult = await cred.user.getIdTokenResult();
  const approved = tokenResult.claims.approved === true || tokenResult.claims.admin === true;
  if (!approved) {
    await signOut(auth).catch(() => {});
    throw new Error('Your account is pending review by the Student Union Executive Board. You will be able to log in once your application is approved.');
  }

  // A Google sign-in for this email was refused because the account has a
  // password: now that the password proved who this is, attach Google so next
  // time is one tap. Best-effort — the sign-in itself already succeeded.
  if (pendingGoogle) await linkWithCredential(cred.user, pendingGoogle).catch((err) => console.warn('Could not link Google:', err?.code));

  return { user: { uid: cred.user.uid, email: cred.user.email } };
}

/** An error whose message is meant for the person, plus extra fields for the form. */
function signInError(message, extra = {}) {
  return Object.assign(new Error(message), extra);
}

/**
 * Sign in with Google — for existing members only. The Google account must use
 * the email the member registered with; the Auth uid (and so the member doc and
 * claims) is the same account, never a new one.
 * - Email already has a password (non-Gmail addresses): throws with
 *   `needsPassword` + `pendingGoogle`; signing in with the password once links
 *   Google (loginAccount's third argument).
 * - No account for that email: the just-created Auth user is deleted again, so
 *   Google can't be used to skip registration.
 * - Pending/unapproved: signed out, same message as the password path.
 * Throws an error with `quiet: true` when the person simply closed the popup.
 */
export async function loginWithGoogle() {
  if (!isFirebaseConfigured || !auth) throw new Error('Firebase is not configured.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  let cred;
  try {
    cred = await signInWithPopup(auth, provider);
  } catch (err) {
    const code = err?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') throw signInError('', { quiet: true });
    if (code === 'auth/account-exists-with-different-credential') {
      const email = err?.customData?.email || '';
      throw signInError(`${email || 'This email'} already has a password. Sign in with it once below — Google will then be linked, so next time it's one tap.`, {
        needsPassword: true, email, pendingGoogle: GoogleAuthProvider.credentialFromError(err),
      });
    }
    if (code === 'auth/user-disabled') throw signInError('This account is no longer active. If you think this is a mistake, please contact the Student Union Executive Board.');
    if (code === 'auth/popup-blocked') throw signInError('Your browser blocked the Google window. Allow pop-ups for this site and try again.');
    if (code === 'auth/operation-not-allowed') throw signInError("Google sign-in isn't switched on yet. Use your email and password for now.");
    throw signInError('Google sign-in failed. Please try again, or use your email and password.');
  }

  const tokenResult = await cred.user.getIdTokenResult();
  if (tokenResult.claims.approved === true || tokenResult.claims.admin === true) {
    return { user: { uid: cred.user.uid, email: cred.user.email } };
  }
  const email = cred.user.email || 'this Google account';
  if (getAdditionalUserInfo(cred)?.isNewUser) {
    // Not a member: undo the account Google just created (fresh sign-in, so
    // delete() is allowed), rather than leave an orphan Auth user behind.
    await cred.user.delete().catch(() => signOut(auth).catch(() => {}));
    throw signInError(`No member account uses ${email}. Sign in with the email you registered with, or register first.`);
  }
  await signOut(auth).catch(() => {});
  throw signInError('Your account is pending review by the Student Union Executive Board. You will be able to log in once your application is approved.');
}

/**
 * Sign in inside the Telegram Mini App. Telegram signs `initData` with the bot
 * token; the telegramSignIn function checks it and that the Telegram account is
 * linked to an active member, then returns a custom token for THAT member's
 * uid — the same account, claims and member doc as a normal sign-in.
 */
export async function signInWithTelegram(initData) {
  if (!isFirebaseConfigured || !auth || !functions) throw new Error('Firebase is not configured.');
  const { data } = await httpsCallable(functions, 'telegramSignIn')({ initData });
  await signInWithCustomToken(auth, data.token);
}

export async function logoutAccount() {
  if (!isFirebaseConfigured || !auth) {
    return;
  }
  await signOut(auth).catch((err) => console.error('Logout error:', err));
}

/**
 * Change the current user's password (requires the current password to reauth).
 */
export async function changeAccountPassword(currentPassword, newPassword) {
  if (!isFirebaseConfigured || !auth?.currentUser) {
    throw new Error('You must be signed in to change your password.');
  }
  const user = auth.currentUser;
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  try {
    await reauthenticateWithCredential(user, credential);
  } catch {
    throw new Error('Current password is incorrect.');
  }
  try {
    await updatePassword(user, newPassword);
  } catch (err) {
    // Same policy rejection as registration — translate it rather than leaking
    // the raw SDK message into the profile dialog.
    if (err?.code === 'auth/weak-password' || err?.code === 'auth/password-does-not-meet-requirements') {
      throw new Error(await checkPasswordPolicy(newPassword) || 'Password does not meet the required strength.');
    }
    throw err;
  }
  return { success: true, message: 'Password updated successfully.' };
}

/**
 * Send a password-reset email.
 */
export async function sendPasswordReset(email) {
  if (!isFirebaseConfigured || !auth) {
    throw new Error('Firebase is not configured.');
  }
  await sendPasswordResetEmail(auth, email.trim());
  return { success: true };
}

/**
 * Approve a pending applicant: creates their member profile and grants access
 * (approved claim) via the admin-only approveMember Cloud Function.
 */
export async function approveMemberAccount(uid, memberData) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const approveFn = httpsCallable(functions, 'approveMember');
  const result = await approveFn({ uid, memberData });
  return result.data;
}

/**
 * Reject a pending application (records reason + emails the applicant) via the
 * admin-only rejectApplication Cloud Function.
 */
export async function rejectApplicationAccount(uid, reason) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const rejectFn = httpsCallable(functions, 'rejectApplication');
  const result = await rejectFn({ uid, reason });
  return result.data;
}

/**
 * Archive a member (admin only) via Cloud Function: marks them a former member
 * AND revokes their approved/admin claims + refresh tokens, so archiving is a
 * real offboarding, not just a directory flag.
 */
export async function archiveMemberAccount(uid) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const fn = httpsCallable(functions, 'archiveMember');
  const result = await fn({ uid });
  return result.data;
}

/**
 * Permanently delete a member (admin only) via Cloud Function. Revokes their
 * claims and removes their Auth account BEFORE deleting the member doc, so a
 * deleted member can never retain access (the rules read a missing doc as "not
 * archived"). Irreversible — use archiveMemberAccount for reversible offboarding.
 */
export async function deleteMemberAccount(uid) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const fn = httpsCallable(functions, 'deleteMember');
  const result = await fn({ uid });
  return result.data;
}

/**
 * Restore an archived member (admin only) via Cloud Function: re-activates the
 * member doc and re-grants the `approved` claim (never `admin` — that requires
 * an explicit re-promotion).
 */
export async function restoreMemberAccount(uid) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const fn = httpsCallable(functions, 'restoreMember');
  const result = await fn({ uid });
  return result.data;
}

/**
 * Promote an existing member to administrator via Cloud Function.
 */
export async function promoteMemberToAdmin(targetUid) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const promoteFn = httpsCallable(functions, 'promoteToAdmin');
  const result = await promoteFn({ targetUid });
  return result.data;
}

/**
 * Change a member's sign-in email (admin only) via Cloud Function. Updates both
 * Firebase Auth and the member document so they stay in sync.
 */
export async function changeMemberEmailAccount(uid, email) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const fn = httpsCallable(functions, 'changeMemberEmail');
  const result = await fn({ uid, email });
  return result.data;
}

// Auth error codes that mean this account's credentials are no longer valid —
// archived (disabled + tokens revoked), or deleted outright. These must end the
// session. Everything else (typically auth/network-request-failed) is transient
// and must NOT sign a legitimate member out.
const REVOKED_AUTH_CODES = new Set([
  'auth/user-token-expired',
  'auth/user-disabled',
  'auth/invalid-user-token',
  'auth/user-not-found',
]);

/**
 * Subscribe to authentication state. Emits null when signed out, otherwise the
 * uid/email plus approved/admin flags derived from custom claims.
 */
export function subscribeToAuthState(callback) {
  if (!isFirebaseConfigured || !auth) {
    callback(null);
    return () => {};
  }

  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      callback(null);
      return;
    }
    try {
      // Force a refresh rather than accepting the cached token: revoking a claim
      // does NOT invalidate an ID token already issued (they live ~1h), so a
      // member archived mid-session would otherwise keep a working session until
      // their token happened to expire. Forcing the exchange makes an archived
      // account's revoked refresh token fail here, immediately.
      const tokenResult = await user.getIdTokenResult(true);
      const isAdmin = tokenResult.claims.admin === true;
      const approved = tokenResult.claims.approved === true || isAdmin;
      callback({ uid: user.uid, email: user.email, isAdmin, approved, authUser: user });
    } catch (err) {
      if (REVOKED_AUTH_CODES.has(err?.code)) {
        // Archived/disabled/deleted: end the session instead of leaving a
        // half-authenticated shell on screen.
        await signOut(auth).catch(() => {});
        callback(null);
        return;
      }
      // Transient (offline, etc.) — fall back to the cached claims so we don't
      // bounce a legitimate member to the login page over a flaky connection.
      console.error('Error refreshing token claims:', err);
      try {
        const cached = await user.getIdTokenResult();
        const isAdmin = cached.claims.admin === true;
        callback({ uid: user.uid, email: user.email, isAdmin, approved: cached.claims.approved === true || isAdmin, authUser: user });
      } catch {
        callback({ uid: user.uid, email: user.email, isAdmin: false, approved: false, authUser: user });
      }
    }
  });
}

/** Settings → Admins: the real admins (from Auth claims), or with meOnly just { isOwner, ownerConfigured }. */
export async function fetchAdminRoster(meOnly = false) {
  if (!isFirebaseConfigured || !functions) throw new Error('Firebase is not configured.');
  const { data } = await httpsCallable(functions, 'adminRoster')({ meOnly });
  return data;
}

/** Take someone's admin rights away (owner only; they stay a member). */
export async function removeAdminRights(targetUid) {
  if (!isFirebaseConfigured || !functions) throw new Error('Firebase is not configured.');
  const { data } = await httpsCallable(functions, 'removeAdmin')({ targetUid });
  return data;
}
