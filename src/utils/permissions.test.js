import { describe, it, expect } from 'vitest';
import {
  isAssignedMember,
  isCreator,
  isRoutedManager,
  isParty,
  canAccess,
  isMine,
  canApproveProposal,
  canDeleteProject,
  findOwnMember,
  findMemberByRef,
} from './permissions';

// Alice carries every identity kind, so we can assert legacy name/email matches.
const alice = { id: 'u-alice', uid: 'u-alice', email: 'alice@su.edu', username: 'alice', name: 'Alice' };
const bob = { id: 'u-bob', email: 'bob@su.edu' };
const manager = { id: 'u-mgr' };
const admin = { id: 'u-admin', isAdmin: true };

describe('isAssignedMember', () => {
  it('matches by member id', () => {
    expect(isAssignedMember({ assignedMembers: ['u-alice'] }, alice)).toBe(true);
    expect(isAssignedMember({ assignedMembers: ['u-alice'] }, bob)).toBe(false);
  });
  it('tolerates legacy name / username / email entries', () => {
    expect(isAssignedMember({ assignedMembers: ['Alice'] }, alice)).toBe(true);
    expect(isAssignedMember({ assignedMembers: ['alice'] }, alice)).toBe(true);
    expect(isAssignedMember({ assignedMembers: ['alice@su.edu'] }, alice)).toBe(true);
  });
  it('is false for missing / empty / non-array assignedMembers', () => {
    expect(isAssignedMember({}, alice)).toBe(false);
    expect(isAssignedMember({ assignedMembers: [] }, alice)).toBe(false);
    expect(isAssignedMember({ assignedMembers: 'nope' }, alice)).toBe(false);
  });
  it('is false for a null user', () => {
    expect(isAssignedMember({ assignedMembers: ['u-alice'] }, null)).toBe(false);
  });
});

describe('isCreator', () => {
  it('matches createdBy by uid or email', () => {
    expect(isCreator({ createdBy: 'u-alice' }, alice)).toBe(true);
    expect(isCreator({ createdBy: 'alice@su.edu' }, alice)).toBe(true);
    expect(isCreator({ createdBy: 'u-alice' }, bob)).toBe(false);
  });
  it('is false when createdBy is absent', () => {
    expect(isCreator({}, alice)).toBe(false);
  });
});

describe('isRoutedManager', () => {
  it('matches proposedTo by id (and defensively email/uid)', () => {
    expect(isRoutedManager({ proposedTo: 'u-mgr' }, manager)).toBe(true);
    expect(isRoutedManager({ proposedTo: 'bob@su.edu' }, bob)).toBe(true);
    expect(isRoutedManager({ proposedTo: 'u-mgr' }, alice)).toBe(false);
  });
  it('is false when proposedTo is null (top-level proposal)', () => {
    expect(isRoutedManager({ proposedTo: null }, manager)).toBe(false);
  });
});

describe('isParty', () => {
  it('is true for creator, proposer, routed manager, organizer, and assignee', () => {
    expect(isParty({ createdBy: 'u-alice' }, alice)).toBe(true);
    expect(isParty({ proposedBy: 'u-alice' }, alice)).toBe(true);
    expect(isParty({ proposedTo: 'u-mgr' }, manager)).toBe(true);
    expect(isParty({ organizer: 'u-alice' }, alice)).toBe(true);
    expect(isParty({ assignedMembers: ['u-alice'] }, alice)).toBe(true);
  });
  it('is false for an unrelated member', () => {
    expect(isParty({ createdBy: 'u-someone', assignedMembers: ['u-else'] }, bob)).toBe(false);
  });
  it('is false for null item or null user', () => {
    expect(isParty(null, alice)).toBe(false);
    expect(isParty({ createdBy: 'u-alice' }, null)).toBe(false);
  });
});

describe('canAccess', () => {
  it('lets an admin access any item, even one they are not a party to', () => {
    expect(canAccess({ createdBy: 'u-stranger' }, admin)).toBe(true);
  });
  it('lets a party access their own item', () => {
    expect(canAccess({ assignedMembers: ['u-alice'] }, alice)).toBe(true);
  });
  it('denies a non-party, non-admin member', () => {
    expect(canAccess({ createdBy: 'u-alice' }, bob)).toBe(false);
  });
  it('denies a logged-out (null) user', () => {
    expect(canAccess({ createdBy: 'u-alice' }, null)).toBe(false);
  });
});

describe('isMine', () => {
  it('is true only when the user is genuinely a party (no admin shortcut)', () => {
    // The key distinction vs canAccess: an admin who is not a party is NOT "mine".
    expect(isMine({ createdBy: 'u-stranger' }, admin)).toBe(false);
    expect(isMine({ createdBy: 'u-admin' }, admin)).toBe(true);
    expect(isMine({ assignedMembers: ['u-alice'] }, alice)).toBe(true);
  });
});

describe('canApproveProposal', () => {
  it('lets an admin approve any proposal', () => {
    expect(canApproveProposal({ proposedTo: 'u-mgr' }, admin)).toBe(true);
    expect(canApproveProposal({ proposedTo: null }, admin)).toBe(true);
  });
  it('lets the routed manager approve', () => {
    expect(canApproveProposal({ proposedTo: 'u-mgr' }, manager)).toBe(true);
  });
  it('does not let the proposer approve their own proposal', () => {
    expect(canApproveProposal({ proposedBy: 'u-alice', proposedTo: 'u-mgr' }, alice)).toBe(false);
  });
  it('does not let an unrelated member approve', () => {
    expect(canApproveProposal({ proposedTo: 'u-mgr' }, bob)).toBe(false);
  });
});

describe('findOwnMember', () => {
  const mine = { id: 'A', uid: 'A', email: 'a@x.com', name: 'Alice' };
  // B copied A's email (and username) onto their own doc, and sorts first.
  const impostor = { id: 'B', uid: 'B', email: 'a@x.com', username: 'alice', name: 'Bob' };

  it('prefers the doc keyed by my uid even when another doc sorts first with my email', () => {
    expect(findOwnMember([impostor, mine], 'A', 'a@x.com')).toBe(mine);
  });
  it('matches by the uid field when the doc id is different', () => {
    const legacyKeyed = { id: 'member_1', uid: 'A', email: 'old@x.com' };
    expect(findOwnMember([impostor, legacyKeyed], 'A', 'a@x.com')).toBe(legacyKeyed);
  });
  it('falls back to email only for an unbound legacy doc', () => {
    const docOnly = { id: 'member_2', email: 'A@X.com', name: 'Alice (added by hand)' };
    expect(findOwnMember([docOnly], 'A', 'a@x.com')).toBe(docOnly);
  });
  it('never resolves to a doc bound to a DIFFERENT account via email', () => {
    expect(findOwnMember([impostor], 'A', 'a@x.com')).toBeUndefined();
  });
  it('returns undefined for missing input', () => {
    expect(findOwnMember(undefined, 'A', 'a@x.com')).toBeUndefined();
    expect(findOwnMember([mine], null, 'a@x.com')).toBeUndefined();
    expect(findOwnMember([{ id: 'member_3' }], 'A', '')).toBeUndefined();
  });
});

describe('findMemberByRef', () => {
  const real = { id: 'A', uid: 'A', username: 'alice' };
  const squatter = { id: 'B', uid: 'B', username: 'A' }; // username set to A's id

  it('an exact id wins over another doc whose username equals it', () => {
    expect(findMemberByRef([squatter, real], 'A')).toBe(real);
  });
  it('still resolves legacy username links', () => {
    expect(findMemberByRef([squatter, real], 'alice')).toBe(real);
  });
  it('matches by uid field', () => {
    const keyed = { id: 'member_1', uid: 'C' };
    expect(findMemberByRef([keyed], 'C')).toBe(keyed);
  });
  it('returns undefined for unknown or empty refs', () => {
    expect(findMemberByRef([real], 'nobody')).toBeUndefined();
    expect(findMemberByRef([real], '')).toBeUndefined();
  });
});

describe('needsApproval', () => {
  it('defaults to required; only an explicit false switches it off', async () => {
    const { needsApproval } = await import('./permissions');
    expect(needsApproval({}, 'projects')).toBe(true);
    expect(needsApproval(undefined, 'events')).toBe(true);
    expect(needsApproval({ approvals: { projects: false } }, 'projects')).toBe(false);
    expect(needsApproval({ approvals: { projects: false } }, 'events')).toBe(true);
    expect(needsApproval({ approvals: { events: true } }, 'events')).toBe(true);
  });
});

describe('canDeleteProject (since 2026-12-21)', () => {
  const me = { id: 'u1', uid: 'u1', email: 'u1@x.com' };
  it('the creator, the proposer and admins; not a member who only joined', () => {
    expect(canDeleteProject({ createdBy: 'u1', assignedMembers: [] }, me)).toBe(true);
    expect(canDeleteProject({ createdBy: 'u1@x.com' }, me)).toBe(true);
    expect(canDeleteProject({ proposedBy: 'u1' }, me)).toBe(true);
    expect(canDeleteProject({ createdBy: 'boss', assignedMembers: ['u1'] }, me)).toBe(false);
    expect(canDeleteProject({ createdBy: 'boss', assignedMembers: ['u1'] }, { ...me, isAdmin: true })).toBe(true);
    expect(canDeleteProject(null, me)).toBe(false);
    expect(canDeleteProject({ createdBy: 'u1' }, null)).toBe(false);
  });
});
