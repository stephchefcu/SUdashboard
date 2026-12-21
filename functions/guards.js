// Pure authorization decisions for the callables in index.js. Kept free of any
// Firebase import so they can be unit-tested without the Functions runtime
// (see guards.test.js, run by `npm test`).

/**
 * Why a caller holding an `admin` token claim may NOT act as an admin, or null
 * when they may.
 *
 * The token claim alone is not enough, for the same reason firestore.rules
 * check the member doc in isApproved(): archiving or deleting an admin revokes
 * their claims and refresh tokens, but onCall only verifies the ID token's
 * signature and expiry — not revocation — so the token they already hold keeps
 * saying `admin: true` for up to ~1h. Without this check an archived admin
 * could, in that window, restore their own account or approve a sock-puppet
 * application as Admin. So the claim is re-read from the Auth account itself
 * (what archive/delete actually change) along with the member doc.
 *
 * A MISSING member doc is deliberately not a denial, matching isArchived() in
 * firestore.rules: script-seeded admins may hold the claim without a doc.
 *
 * @param {object} tokenClaims  request.auth.token
 * @param {object|null} userRecord  admin.auth().getUser(uid), or null if the account is gone
 * @param {object|null} memberData  the caller's member doc data, or null if none
 * @returns {string|null}
 */
function adminDenialReason(tokenClaims, userRecord, memberData) {
  if (!tokenClaims || tokenClaims.admin !== true) return "no admin claim on token";
  if (!userRecord) return "auth account no longer exists";
  if (userRecord.disabled) return "auth account is disabled";
  if ((userRecord.customClaims || {}).admin !== true) return "admin claim has been revoked";
  if (memberData && memberData.status === "archived") return "member is archived";
  return null;
}

/**
 * The explicit recipients a notifyTelegram caller may actually reach.
 *
 * Admins are unrestricted. A non-admin may only notify the participants of the
 * item the notice is about (`allowed`, resolved server-side from that doc), and
 * only if they are a participant themselves — otherwise any approved member
 * could DM the whole team of a project they have nothing to do with. Items may
 * reference people by uid or (legacy) email, so the caller matches on either,
 * mirroring isPartyTo() in firestore.rules.
 *
 * @param {object} opts
 * @param {string} opts.callerUid
 * @param {string|null} opts.callerEmail
 * @param {boolean} opts.isAdmin
 * @param {Set<string>} opts.allowed  participants of the referenced item
 * @param {Array} opts.requested  recipientIds from the caller
 * @param {number} opts.cap  max recipients for a non-admin
 * @returns {string[]}
 */
function permittedRecipients({ callerUid, callerEmail, isAdmin, allowed, requested, cap }) {
  const list = (Array.isArray(requested) ? requested : []).filter(Boolean).map(String);
  if (isAdmin) return list;
  const callerIsParty = allowed.has(String(callerUid)) || (!!callerEmail && allowed.has(String(callerEmail)));
  if (!callerIsParty) return [];
  return list.filter((uid) => allowed.has(uid)).slice(0, cap);
}

/**
 * Whether notifyNewRegistration should announce this application. Only a
 * pending application that has not been announced yet — otherwise an applicant
 * could call the function in a loop and flood every admin's Telegram.
 *
 * @param {object|null} application  the caller's application doc data
 * @returns {boolean}
 */
function shouldAnnounceRegistration(application) {
  return !!application && application.status === "pending" && !application.notifiedAt;
}

/**
 * May this signed-in account link a Telegram chat? Only an active member: an
 * approved (or admin) claim AND a member doc that isn't archived. Linking
 * writes the chat id onto members/{uid}, and every broadcast (new events,
 * monthly highlights) goes to member docs with a chat id — so letting a
 * registered-but-unapproved account link would hand a stranger the members'
 * news (and leave a nameless stub "member" doc). Returns a reason, or null.
 */
function telegramLinkDenial(tokenClaims, memberData) {
  if (!tokenClaims || (tokenClaims.approved !== true && tokenClaims.admin !== true)) return "not an approved member";
  if (!memberData) return "no member record";
  if (((memberData.status) || "") === "archived") return "member archived";
  return null;
}


/**
 * The owner account ids from config (OWNER_UIDS in functions/.env — the
 * FUNCTIONS_ENV secret in CI): comma / space separated. Pinned to UIDs, not
 * emails, because an admin can change a member's sign-in email
 * (changeMemberEmail) but nobody can change a UID.
 * @returns {Set<string>}
 */
function parseOwnerIds(value) {
  return new Set(String(value || "").split(/[\s,]+/).map((s) => s.trim()).filter((s) => /^[A-Za-z0-9_-]{1,128}$/.test(s)));
}

/**
 * May this caller (already an admin, by requireAdmin) change who is an admin?
 * Only an owner may — and with no owner configured, nobody may (fail closed:
 * existing admins keep their rights, they just can't hand them out).
 * An owner can't remove themselves or another owner here: owners change only
 * in config.
 * @param {{ callerUid: string, owners: Set<string>, action: 'add'|'remove', targetUid?: string }} p
 * @returns {string|null} why not, or null when allowed
 */
function adminChangeDenial({ callerUid, owners, action, targetUid }) {
  if (!owners || owners.size === 0) return "No owner is set up yet, so admins can't be added or removed.";
  if (!owners.has(String(callerUid))) return "Only the owner can add or remove admins.";
  if (action === "remove" && String(targetUid) === String(callerUid)) return "You can't remove yourself.";
  if (action === "remove" && owners.has(String(targetUid))) return "Owners can't be removed here.";
  return null;
}

/**
 * May an admin change, archive or delete account `targetUid`? (since 2026-12-21)
 * Each of those can strip someone's admin rights (archive / delete revoke the
 * claims) or hand their account to someone else (a new sign-in email, then a
 * password reset). So, like promoting and removing admins (adminChangeDenial):
 * an owner's account is never a target, except the owner changing their own
 * email; another admin's only for an owner. `targetIsAdmin` comes from the
 * target's Auth claims, read fresh. Without this any admin could take over the
 * owner's account and with it the power to add and remove admins.
 */
function adminTargetDenial({ callerUid, owners, targetUid, targetIsAdmin }) {
  const caller = String(callerUid);
  const target = String(targetUid);
  const ownerSet = owners || new Set();
  if (ownerSet.has(target) && target !== caller) return "The owner's account can't be changed by an admin.";
  if (targetIsAdmin && target !== caller && !ownerSet.has(caller)) return "Only the owner can change another admin's account.";
  return null;
}

/**
 * May member doc `memberId` act as Auth account `accountUid`? A member doc's
 * `uid` field is only data (admins can edit any field, and until 2026-12-07 a
 * member could edit their own), never proof: trusting it let a member set
 * `uid` to an admin's and be signed in AS that admin by the Mini App, or act
 * with their claims through the bot. So it may only when the account IS the
 * doc (doc id = uid), or when the doc found FROM the account (`ownDocId`, by
 * findOwnMemberDoc) is this doc.
 */
function memberOwnsAccount(memberId, accountUid, ownDocId) {
  if (!memberId || !accountUid) return false;
  return String(memberId) === String(accountUid) || (ownDocId != null && String(ownDocId) === String(memberId));
}

/**
 * May this Telegram chat be linked to member `targetId`? Not while it's linked to
 * another active member: one chat on two member docs makes linkedMember pick one
 * of them at random, so the holder could act — and get messages — as the other
 * (happened 2026-12-10: someone opened a teammate's link in their own Telegram).
 * Archived docs and nameless stubs (not members) don't count.
 * `holders` = the member docs with this telegramChatId: { id, status, name }.
 */
function chatLinkConflict(holders, targetId) {
  return (holders || []).some((h) => h && String(h.id) !== String(targetId)
    && String(h.status || "") !== "archived" && String(h.name || "").trim() !== "");
}

/**
 * notifyTelegram's limit for non-admins: at most `max` calls in `windowMs`.
 * `times` are the caller's earlier call times (ms); returns whether this one may go
 * and the list to store (only the window's, so it never grows).
 */
const NOTICE_MAX = 30;
const NOTICE_WINDOW_MS = 10 * 60e3;
function noticeThrottle(times, nowMs, max = NOTICE_MAX, windowMs = NOTICE_WINDOW_MS) {
  const recent = (Array.isArray(times) ? times : []).filter((t) => typeof t === "number" && t <= nowMs && nowMs - t < windowMs);
  const ok = recent.length < max;
  return { ok, times: ok ? [...recent, nowMs] : recent };
}

module.exports = { noticeThrottle, adminDenialReason, permittedRecipients, shouldAnnounceRegistration, telegramLinkDenial, parseOwnerIds, adminChangeDenial, adminTargetDenial, memberOwnsAccount, chatLinkConflict };
