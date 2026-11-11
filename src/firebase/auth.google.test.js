// loginWithGoogle / loginAccount branching, with Firebase Auth mocked (the real
// popup needs Google's servers). Run by `npm test`.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  popup: null, userClaims: {}, isNewUser: false, deleted: false, signedOut: false, linked: null,
  user: () => ({
    uid: 'u1', email: 'a@uni.edu',
    getIdTokenResult: async () => ({ claims: h.userClaims }),
    delete: async () => { h.deleted = true; },
  }),
}));

vi.mock('./config', () => ({ auth: {}, db: {}, functions: {}, isFirebaseConfigured: true }));
vi.mock('firebase/firestore', () => ({ doc: vi.fn(), setDoc: vi.fn() }));
vi.mock('firebase/functions', () => ({ httpsCallable: vi.fn() }));
vi.mock('firebase/auth', () => {
  class GoogleAuthProvider {
    setCustomParameters() {}
    static credentialFromError() { return { pending: true }; }
  }
  return {
    GoogleAuthProvider,
    signInWithPopup: async () => {
      if (h.popup instanceof Error) throw h.popup;
      return { user: h.user() };
    },
    getAdditionalUserInfo: () => ({ isNewUser: h.isNewUser }),
    signInWithEmailAndPassword: async () => ({ user: h.user() }),
    linkWithCredential: async (_user, cred) => { h.linked = cred; },
    signOut: async () => { h.signedOut = true; },
    createUserWithEmailAndPassword: vi.fn(), onAuthStateChanged: vi.fn(), updatePassword: vi.fn(),
    reauthenticateWithCredential: vi.fn(), EmailAuthProvider: {}, sendPasswordResetEmail: vi.fn(), validatePassword: vi.fn(),
  };
});

const { loginWithGoogle, loginAccount } = await import('./auth');
const err = (code, extra = {}) => Object.assign(new Error(code), { code, ...extra });

beforeEach(() => Object.assign(h, { popup: null, userClaims: {}, isNewUser: false, deleted: false, signedOut: false, linked: null }));

describe('loginWithGoogle', () => {
  it('lets an approved member in', async () => {
    h.userClaims = { approved: true };
    await expect(loginWithGoogle()).resolves.toEqual({ user: { uid: 'u1', email: 'a@uni.edu' } });
  });
  it('a Google account that is not a member is refused and deleted again', async () => {
    h.isNewUser = true;
    await expect(loginWithGoogle()).rejects.toThrow(/No member account uses a@uni.edu/);
    expect(h.deleted).toBe(true);
  });
  it('an existing but unapproved account is signed out, not deleted', async () => {
    await expect(loginWithGoogle()).rejects.toThrow(/pending review/);
    expect(h.signedOut).toBe(true);
    expect(h.deleted).toBe(false);
  });
  it('an email with a password: asks for it once and hands back the Google credential', async () => {
    h.popup = err('auth/account-exists-with-different-credential', { customData: { email: 'a@uni.edu' } });
    const e = await loginWithGoogle().catch((x) => x);
    expect(e.needsPassword).toBe(true);
    expect(e.email).toBe('a@uni.edu');
    expect(e.pendingGoogle).toEqual({ pending: true });
    expect(e.message).toMatch(/already has a password/);
  });
  it('closing the popup is quiet', async () => {
    h.popup = err('auth/popup-closed-by-user');
    expect((await loginWithGoogle().catch((x) => x)).quiet).toBe(true);
  });
  it('archived account', async () => {
    h.popup = err('auth/user-disabled');
    await expect(loginWithGoogle()).rejects.toThrow(/no longer active/);
  });
});

describe('loginAccount links a pending Google credential', () => {
  it('after a successful password sign-in', async () => {
    h.userClaims = { approved: true };
    await loginAccount('a@uni.edu', 'pw', { pending: true });
    expect(h.linked).toEqual({ pending: true });
  });
  it('never for an unapproved account', async () => {
    await expect(loginAccount('a@uni.edu', 'pw', { pending: true })).rejects.toThrow(/pending review/);
    expect(h.linked).toBeNull();
  });
});
