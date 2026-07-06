import { 
  signInWithCustomToken, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { auth, functions, isFirebaseConfigured } from './config';

/**
 * Register a new account via Cloud Function and sign in with custom token.
 */
export async function registerAccount(data) {
  if (!isFirebaseConfigured || !functions || !auth) {
    throw new Error('Firebase is not configured. Please add credentials in .env file.');
  }
  try {
    const registerFn = httpsCallable(functions, 'registerUser');
    const result = await registerFn(data);
    const { token, user, status, message } = result.data || {};
    
    if (status === 'pending' && !token) {
      return { user, status: 'pending', message };
    }

    if (!token) {
      throw new Error('Failed to generate authentication token.');
    }
    
    await signInWithCustomToken(auth, token);
    return { user, token, status: 'active' };
  } catch (err) {
    console.error('Registration error:', err);
    throw new Error(err.message || 'Registration failed. Please try again.');
  }
}

/**
 * Log in to an existing account via Cloud Function and sign in with custom token.
 */
export async function loginAccount(emailOrUsername, password) {
  if (!isFirebaseConfigured || !functions || !auth) {
    throw new Error('Firebase is not configured. Please add credentials in .env file.');
  }
  try {
    const loginFn = httpsCallable(functions, 'loginUser');
    const result = await loginFn({ emailOrUsername, password });
    const { token, user } = result.data || {};
    
    if (!token) {
      throw new Error('Failed to generate authentication token.');
    }
    
    await signInWithCustomToken(auth, token);
    return { user, token };
  } catch (err) {
    console.error('Login error:', err);
    throw new Error(err.message || 'Invalid email/username or password.');
  }
}

/**
 * Log out of the current account.
 */
export async function logoutAccount() {
  if (!isFirebaseConfigured || !auth) {
    return;
  }
  try {
    await signOut(auth);
  } catch (err) {
    console.error('Logout error:', err);
    throw new Error(err.message || 'Logout failed.');
  }
}

/**
 * Change account password via Cloud Function.
 */
export async function changeAccountPassword(currentPassword, newPassword) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  try {
    const changePwdFn = httpsCallable(functions, 'changePassword');
    const result = await changePwdFn({ currentPassword, newPassword });
    return result.data;
  } catch (err) {
    console.error('Change password error:', err);
    throw new Error(err.message || 'Failed to update password.');
  }
}

/**
 * Promote an existing member to administrator via Cloud Function.
 */
export async function promoteMemberToAdmin(targetUid) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  try {
    const promoteFn = httpsCallable(functions, 'promoteToAdmin');
    const result = await promoteFn({ targetUid });
    return result.data;
  } catch (err) {
    console.error('Promote to admin error:', err);
    throw new Error(err.message || 'Failed to promote member to admin.');
  }
}

/**
 * Subscribe to authentication state changes.
 * Returns an unsubscribe function.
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
      // Force token refresh to get latest custom claims if needed, or get existing token result
      const idTokenResult = await user.getIdTokenResult();
      const isAdmin = idTokenResult.claims?.admin === true;
      callback({
        uid: user.uid,
        email: user.email,
        isAdmin,
        authUser: user
      });
    } catch (err) {
      console.error('Error fetching token claims:', err);
      callback({
        uid: user.uid,
        email: user.email,
        isAdmin: false,
        authUser: user
      });
    }
  });
}
