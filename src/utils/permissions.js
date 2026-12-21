// Pure, framework-free permission predicates for the Projects / Events / Meetings
// pages. Extracted so the "who is a party to this item / who can approve it" logic
// lives in one unit-tested place instead of being copy-pasted (and drifting)
// across pages. These mirror the server-side isPartyTo() check in firestore.rules
// on the CLIENT, purely to gate the UI — the rules remain the real enforcement.
//
// Legacy tolerance: some older docs stored a member's name/username/email in
// assignedMembers (or a uid/email in createdBy/proposedTo) instead of the member
// id, so the identity checks accept all of those.

/** Every identity an item field might reference this user by. */
export function userIdentities(user) {
  if (!user) return [];
  return [user.id, user.uid, user.email, user.username, user.name].filter(Boolean);
}

/** Is `value` one of the user's identities? */
export function matchesUser(value, user) {
  return !!value && userIdentities(user).includes(value);
}

/** Is `user` listed in item.assignedMembers (by id, or legacy name/username/email)? */
export function isAssignedMember(item, user) {
  const assigned = Array.isArray(item?.assignedMembers) ? item.assignedMembers : [];
  return assigned.some((entry) => matchesUser(entry, user));
}

/** Is `user` the creator? `createdBy` may hold a uid or an email. */
export function isCreator(item, user) {
  const by = item?.createdBy;
  return !!by && (by === user?.id || by === user?.uid || by === user?.email);
}

/** Is `user` the manager a proposal was routed to (`proposedTo`)? In practice
 *  proposedTo holds a member id, but we also accept email/uid defensively. */
export function isRoutedManager(item, user) {
  const to = item?.proposedTo;
  return !!to && (to === user?.id || to === user?.email || to === user?.uid);
}

/**
 * Is `user` a "party" to the item — its creator, proposer, routed manager,
 * organizer, or an assigned member? Mirrors isPartyTo() in firestore.rules.
 * Does NOT grant admins access on its own — use {@link canAccess} for that.
 */
export function isParty(item, user) {
  if (!item || !user) return false;
  return (
    isCreator(item, user) ||
    (item.proposedBy != null && item.proposedBy === user.id) ||
    isRoutedManager(item, user) ||
    (item.organizer != null && item.organizer === user.id) ||
    isAssignedMember(item, user)
  );
}

/** Can `user` open/manage the item — an admin, or a party to it. */
export function canAccess(item, user) {
  return !!user && (user.isAdmin === true || isParty(item, user));
}

/**
 * Can `user` delete a project — an admin, its creator or its proposer (since
 * 2026-12-21). Not every member on it: anyone can Join a running project, and
 * joining then deleting let any member wipe out anyone's project. Mirrors the
 * projects delete rule in firestore.rules.
 */
export function canDeleteProject(project, user) {
  if (!project || !user) return false;
  if (user.isAdmin === true) return true;
  return isCreator(project, user) || (project.proposedBy != null && (project.proposedBy === user.id || project.proposedBy === user.uid));
}

/**
 * Is the item personally the user's — a party to it, WITHOUT the admin shortcut?
 * Powers the "Mine" scope so an admin's "mine" shows only their own items.
 */
export function isMine(item, user) {
  return isParty(item, user);
}

/** Can `user` approve/deny a proposal — an admin, or the manager it was routed to. */
export function canApproveProposal(item, user) {
  return !!user && (user.isAdmin === true || isRoutedManager(item, user));
}

/**
 * The member doc that belongs to the signed-in account (`uid` / `email` from
 * Firebase Auth), or undefined.
 *
 * Matched in strict priority order — doc id, then the doc's `uid` field, and
 * only then email — never "first doc matching ANY of them". Members can edit
 * the email (and username) on their own doc, so with a single any-match
 * `find`, member B could copy A's email onto B's doc and, if B's doc happened
 * to sort first, A's session would resolve to B's profile. The email fallback
 * exists only for legacy doc-only members (added by hand, no `uid` field), so
 * it never matches a doc that is already bound to a different account.
 */
export function findOwnMember(members, uid, email) {
  if (!Array.isArray(members) || !uid) return undefined;
  const byId = members.find((m) => m && m.id === uid);
  if (byId) return byId;
  const byUid = members.find((m) => m && m.uid === uid);
  if (byUid) return byUid;
  const e = String(email || '').toLowerCase();
  if (!e) return undefined;
  return members.find((m) => m && !m.uid && m.email && String(m.email).toLowerCase() === e);
}

/**
 * Resolve a member from a route/reference value that may be a doc id, a uid or
 * (legacy links) a username — in that priority order, for the same reason as
 * {@link findOwnMember}: a username is self-editable, so it must never win over
 * an exact id match on another doc.
 */
export function findMemberByRef(members, ref) {
  if (!Array.isArray(members) || !ref) return undefined;
  return members.find((m) => m && m.id === ref)
    || members.find((m) => m && m.uid === ref)
    || members.find((m) => m && m.username === ref);
}

/**
 * Approval switches (Settings → Approvals, settings/approvals). Does a
 * non-admin's new item of this type need approval? true unless an admin
 * switched it off — mirrors needsApproval() in firestore.rules.
 * type: 'projects' | 'events' | 'meetings' | 'announcements'.
 */
export function needsApproval(settings, type) {
  return settings?.approvals?.[type] !== false;
}

/** The live status a type starts in when it's published without approval. */
export const LIVE_STATUS = { projects: 'todo', events: 'upcoming', meetings: 'upcoming', announcements: 'published' };
