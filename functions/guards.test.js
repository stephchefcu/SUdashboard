// Unit tests for functions/guards.js — the authorization decisions behind the
// admin callables, notifyTelegram and notifyNewRegistration. Run by `npm test`.
// guards.js is CommonJS (like the rest of functions/), so load it via require.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { adminDenialReason, permittedRecipients, shouldAnnounceRegistration, telegramLinkDenial, parseOwnerIds, adminChangeDenial, adminTargetDenial } = require('./guards.js');

describe('adminDenialReason', () => {
  const token = { admin: true };
  const liveAdmin = { disabled: false, customClaims: { admin: true, approved: true } };
  const activeDoc = { status: 'active' };

  it('allows an active admin', () => {
    expect(adminDenialReason(token, liveAdmin, activeDoc)).toBeNull();
  });
  it('allows a seeded admin with NO member doc (matches isArchived() in the rules)', () => {
    expect(adminDenialReason(token, liveAdmin, null)).toBeNull();
  });
  it('allows a legacy member doc with no status field', () => {
    expect(adminDenialReason(token, liveAdmin, { name: 'Old admin' })).toBeNull();
  });
  it('refuses a token without the admin claim', () => {
    expect(adminDenialReason({ approved: true }, liveAdmin, activeDoc)).not.toBeNull();
    expect(adminDenialReason({ admin: 'true' }, liveAdmin, activeDoc)).not.toBeNull();
    expect(adminDenialReason(null, liveAdmin, activeDoc)).not.toBeNull();
  });
  // The stale-token cases: the token still says admin, but archive/delete has
  // already revoked it on the account.
  it('refuses an ARCHIVED admin whose old token still says admin', () => {
    const archivedAccount = { disabled: true, customClaims: { admin: false, approved: false } };
    expect(adminDenialReason(token, archivedAccount, { status: 'archived' })).not.toBeNull();
  });
  it('refuses when the account is disabled even if its claims were not revoked', () => {
    expect(adminDenialReason(token, { disabled: true, customClaims: { admin: true } }, activeDoc)).not.toBeNull();
  });
  it('refuses when the admin claim was revoked on the account', () => {
    expect(adminDenialReason(token, { disabled: false, customClaims: { approved: true } }, activeDoc)).not.toBeNull();
    expect(adminDenialReason(token, { disabled: false }, activeDoc)).not.toBeNull();
  });
  it('refuses a DELETED admin (no Auth account any more)', () => {
    expect(adminDenialReason(token, null, null)).not.toBeNull();
  });
  it('refuses when the member doc is archived even if the account looks live', () => {
    expect(adminDenialReason(token, liveAdmin, { status: 'archived' })).not.toBeNull();
  });
});

describe('permittedRecipients', () => {
  const allowed = new Set(['mia', 'bob', 'carol@x.com']);
  const base = { callerUid: 'mia', callerEmail: 'mia@x.com', isAdmin: false, allowed, cap: 40 };

  it('a participant may notify the other participants', () => {
    expect(permittedRecipients({ ...base, requested: ['bob'] })).toEqual(['bob']);
  });
  it('drops recipients who are not participants of the item', () => {
    expect(permittedRecipients({ ...base, requested: ['bob', 'stranger'] })).toEqual(['bob']);
  });
  it('a NON-participant reaches nobody, even listing real participants', () => {
    expect(permittedRecipients({ ...base, callerUid: 'eve', callerEmail: 'eve@x.com', requested: ['mia', 'bob'] })).toEqual([]);
  });
  it('a caller referenced by (legacy) email counts as a participant', () => {
    expect(permittedRecipients({ ...base, callerUid: 'carol', callerEmail: 'carol@x.com', requested: ['bob'] })).toEqual(['bob']);
  });
  it('no valid item reference (empty set) means no explicit recipients', () => {
    expect(permittedRecipients({ ...base, allowed: new Set(), requested: ['bob'] })).toEqual([]);
  });
  it('caps a non-admin\'s recipients', () => {
    const many = Array.from({ length: 50 }, (_, i) => `u${i}`);
    const big = new Set(['mia', ...many]);
    expect(permittedRecipients({ ...base, allowed: big, requested: many })).toHaveLength(40);
  });
  it('admins are unrestricted', () => {
    expect(permittedRecipients({ ...base, isAdmin: true, allowed: new Set(), requested: ['anyone', 'else'] }))
      .toEqual(['anyone', 'else']);
  });
  it('tolerates junk input', () => {
    expect(permittedRecipients({ ...base, requested: undefined })).toEqual([]);
    expect(permittedRecipients({ ...base, requested: [null, '', 'bob'] })).toEqual(['bob']);
  });
});

describe('shouldAnnounceRegistration', () => {
  it('announces a pending application once', () => {
    expect(shouldAnnounceRegistration({ status: 'pending' })).toBe(true);
  });
  it('does not announce it again once stamped', () => {
    expect(shouldAnnounceRegistration({ status: 'pending', notifiedAt: '2026-10-07T00:00:00Z' })).toBe(false);
  });
  it('does not announce a missing, approved or rejected application', () => {
    expect(shouldAnnounceRegistration(null)).toBe(false);
    expect(shouldAnnounceRegistration({ status: 'approved' })).toBe(false);
    expect(shouldAnnounceRegistration({ status: 'rejected' })).toBe(false);
  });
});

describe('telegramLinkDenial', () => {
  it('lets an active approved member (or admin) link', () => {
    expect(telegramLinkDenial({ approved: true }, { status: 'active' })).toBeNull();
    expect(telegramLinkDenial({ admin: true }, { name: 'A' })).toBeNull();
  });
  it('refuses a registered-but-unapproved account, a missing doc, an archived member', () => {
    expect(telegramLinkDenial({}, { status: 'active' })).toMatch(/approved/);
    expect(telegramLinkDenial(null, null)).toMatch(/approved/);
    expect(telegramLinkDenial({ approved: true }, null)).toMatch(/no member/);
    expect(telegramLinkDenial({ approved: true }, { status: 'archived' })).toMatch(/archived/);
  });
});

describe('owner-only admin changes', () => {
  const owners = parseOwnerIds(' ownerA, ownerB  bad/id ');
  it('reads owner ids from config, ignoring junk', () => {
    expect([...owners]).toEqual(['ownerA', 'ownerB']);
    expect(parseOwnerIds('').size).toBe(0);
    expect(parseOwnerIds(undefined).size).toBe(0);
  });
  it('only an owner may add or remove admins', () => {
    expect(adminChangeDenial({ callerUid: 'ownerA', owners, action: 'add', targetUid: 'x' })).toBeNull();
    expect(adminChangeDenial({ callerUid: 'ownerA', owners, action: 'remove', targetUid: 'x' })).toBeNull();
    expect(adminChangeDenial({ callerUid: 'otherAdmin', owners, action: 'add', targetUid: 'x' })).toMatch(/Only the owner/);
  });
  it('fails closed with no owner configured', () => {
    expect(adminChangeDenial({ callerUid: 'ownerA', owners: new Set(), action: 'add' })).toMatch(/No owner/);
  });
  it('an owner cannot remove themselves or another owner', () => {
    expect(adminChangeDenial({ callerUid: 'ownerA', owners, action: 'remove', targetUid: 'ownerA' })).toMatch(/yourself/);
    expect(adminChangeDenial({ callerUid: 'ownerA', owners, action: 'remove', targetUid: 'ownerB' })).toMatch(/Owners/);
  });
});

describe('memberOwnsAccount (whose Auth account a member doc may act as)', () => {
  const { memberOwnsAccount } = require('./guards.js');
  it('the doc whose id is the uid', () => {
    expect(memberOwnsAccount('u1', 'u1', null)).toBe(true);
  });
  it("a legacy doc (id ≠ uid) only when that account's own doc is this one", () => {
    expect(memberOwnsAccount('legacy-7', 'u7', 'legacy-7')).toBe(true);
  });
  it("never just because the doc's uid field names an account — an admin's, say", () => {
    expect(memberOwnsAccount('mallory', 'boss', 'boss')).toBe(false);
    expect(memberOwnsAccount('mallory', 'boss', null)).toBe(false);
    expect(memberOwnsAccount(null, 'boss', null)).toBe(false);
  });
});

describe('chatLinkConflict (one Telegram, one member)', () => {
  const { chatLinkConflict } = require('./guards.js');
  it('refuses a chat already linked to another active member', () => {
    expect(chatLinkConflict([{ id: 'me', name: 'Me', status: 'active' }], 'imona')).toBe(true);
    expect(chatLinkConflict([{ id: 'me', name: 'Me' }], 'imona')).toBe(true); // no status = active
  });
  it('allows a fresh chat, relinking the same member, and ignores archived docs', () => {
    expect(chatLinkConflict([], 'imona')).toBe(false);
    expect(chatLinkConflict([{ id: 'imona', status: 'active' }], 'imona')).toBe(false);
    expect(chatLinkConflict([{ id: 'old', name: 'Old', status: 'archived' }], 'imona')).toBe(false);
    expect(chatLinkConflict([{ id: 'stub' }], 'imona')).toBe(false); // a nameless stub isn't a member
    expect(chatLinkConflict(undefined, 'imona')).toBe(false);
  });
});

describe('adminTargetDenial — changing, archiving or deleting an account (since 2026-12-21)', () => {
  const owners = new Set(['ownerA']);
  const deny = (callerUid, targetUid, targetIsAdmin = false, o = owners) => adminTargetDenial({ callerUid, owners: o, targetUid, targetIsAdmin });
  it("an admin can't touch the owner's account", () => {
    expect(deny('adm', 'ownerA', true)).toMatch(/owner's account/);
    expect(deny('adm', 'ownerA', false)).toMatch(/owner's account/);
  });
  it("only the owner touches another admin's account", () => {
    expect(deny('adm', 'adm2', true)).toMatch(/Only the owner/);
    expect(deny('ownerA', 'adm2', true)).toBeNull();
  });
  it('members are fine for any admin; the owner may change their own email', () => {
    expect(deny('adm', 'member1', false)).toBeNull();
    expect(deny('ownerA', 'ownerA', true)).toBeNull();
    expect(deny('adm', 'adm', true)).toBeNull();
  });
  it('no owner configured: admins still can\'t touch each other', () => {
    expect(deny('adm', 'adm2', true, new Set())).toMatch(/Only the owner/);
    expect(deny('adm', 'member1', false, new Set())).toBeNull();
  });
});

describe("noticeThrottle", () => {
  const { noticeThrottle } = require("./guards");
  const now = 1_000_000_000;
  it("lets up to 30 through in 10 minutes, then refuses", () => {
    const times = Array.from({ length: 29 }, (_, i) => now - i * 1000);
    const r = noticeThrottle(times, now);
    expect(r.ok).toBe(true);
    expect(r.times).toHaveLength(30);
    expect(noticeThrottle(r.times, now + 1).ok).toBe(false);
  });
  it("forgets calls older than the window and junk", () => {
    const old = Array.from({ length: 40 }, () => now - 11 * 60e3);
    const r = noticeThrottle([...old, "x", null, now + 5000], now);
    expect(r).toEqual({ ok: true, times: [now] });
  });
});
