// Pure, framework-free org-chart logic, extracted from OrgChart.jsx so it can be
// unit-tested (the reporting tree, cycle safety, and reassignment guards are the
// parts most likely to break in a way that takes down the whole Team page).

/** Index members by id, skipping anything without an id. */
export function indexById(members = []) {
  const m = new Map();
  members.forEach((x) => x && x.id && m.set(x.id, x));
  return m;
}

/**
 * Build the parent → children map and the list of roots from each member's
 * `reportsTo` link. Cycle-safe: a member whose reportsTo points at a missing
 * member, at themselves, or forms a pure cycle (A→B→A) is surfaced as a root
 * instead of vanishing, so a corrupt link can never hide people or hang render.
 * Roots and each child list are sorted by name for a stable layout.
 */
export function buildTree(members = []) {
  const byId = indexById(members);
  const childrenOf = new Map();
  const rootList = [];

  members.forEach((m) => {
    if (!m || !m.id) return;
    const parent = m.reportsTo && m.reportsTo !== m.id && byId.has(m.reportsTo) ? m.reportsTo : null;
    if (parent) {
      if (!childrenOf.has(parent)) childrenOf.set(parent, []);
      childrenOf.get(parent).push(m);
    } else {
      rootList.push(m);
    }
  });

  // Anything unreachable from a root (i.e. stuck in a cycle) becomes a root.
  const reachable = new Set();
  const walk = (id) => {
    if (reachable.has(id)) return;
    reachable.add(id);
    (childrenOf.get(id) || []).forEach((c) => walk(c.id));
  };
  rootList.forEach((r) => walk(r.id));
  members.forEach((m) => {
    if (m && m.id && !reachable.has(m.id)) { rootList.push(m); walk(m.id); }
  });

  const byName = (a, b) => (a.name || '').localeCompare(b.name || '');
  rootList.sort(byName);
  childrenOf.forEach((list) => list.sort(byName));
  return { roots: rootList, childrenOf, byId };
}

/** All descendant ids of `id`. Iterative + cycle-safe (never revisits a node). */
export function descendantsOf(childrenOf, id) {
  const acc = new Set();
  const stack = [...(childrenOf.get(id) || [])];
  while (stack.length) {
    const n = stack.pop();
    if (!n || acc.has(n.id)) continue;
    acc.add(n.id);
    (childrenOf.get(n.id) || []).forEach((c) => stack.push(c));
  }
  return acc;
}

/**
 * Would moving `draggedId` to report to `targetId` (null = top level) be a
 * valid, non-cyclic, non-no-op reassignment? Encodes the guards shared by the
 * org-chart drag (OrgChart.canDrop) and the Team reassignment handler:
 *   - the dragged member must exist and differ from the target,
 *   - it must actually change the current manager,
 *   - the target must exist (when not top-level), and
 *   - the target must not be one of the dragged member's own reports (a cycle).
 */
export function canReassign(members, draggedId, targetId) {
  if (!draggedId || draggedId === targetId) return false;
  const { byId, childrenOf } = buildTree(members);
  const dragged = byId.get(draggedId);
  if (!dragged) return false;
  if ((dragged.reportsTo || null) === (targetId || null)) return false; // no change
  if (targetId) {
    if (!byId.has(targetId)) return false;
    if (descendantsOf(childrenOf, draggedId).has(targetId)) return false; // cycle
  }
  return true;
}
