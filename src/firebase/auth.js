import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions, isFirebaseConfigured } from './config';
import { MIN_PASSWORD_LENGTH } from '../utils/helpers';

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
    // Both must be translated, or the user sees a raw SDK message.
    if (err.code === 'auth/weak-password' || err.code === 'auth/password-does-not-meet-requirements') {
      throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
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
export async function loginAccount(email, password) {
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

  return { user: { uid: cred.user.uid, email: cred.user.email } };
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
      throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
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
