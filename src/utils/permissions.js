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
