import { useMemo, useState, useRef, useCallback } from 'react';
import { LuUsers, LuGripVertical, LuZoomIn, LuZoomOut, LuMaximize } from 'react-icons/lu';
import { getInitials } from '../utils/helpers';

const ZOOM_MIN = 0.1; // low enough that "Fit" can show a very large tree whole
const ZOOM_MAX = 1.4;
const ZOOM_STEP = 0.1;
const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

/**
 * Team-structure "whiteboard": an org chart built automatically from each
 * member's `reportsTo` link. Everyone can view it; admins can drag a person's
 * card onto another member to make that person their new manager (updates
 * reportsTo), or onto the top bar to make them a top-level lead. Reassignment
 * is cycle-safe — you can't drop someone onto one of their own reports.
 */
export default function OrgChart({ members = [], currentUser, onOpenProfile, onReassign }) {
  const isAdmin = !!currentUser?.isAdmin;
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null); // node id or 'ROOT' currently hovered while dragging
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef(null);
  const treeRef = useRef(null);

  // "Fit": shrink (never enlarge past 100%) so the whole tree is visible inside
  // the scroll viewport. We measure the tree's on-screen size and divide by the
  // current zoom to recover its natural size before computing the new scale.
  const fitToView = useCallback(() => {
    const sc = scrollRef.current;
    const tr = treeRef.current;
    if (!sc || !tr) return;
    const rect = tr.getBoundingClientRect();
    const naturalW = rect.width / (zoom || 1);
    const naturalH = rect.height / (zoom || 1);
    if (naturalW <= 0 || naturalH <= 0) return;
    // clientWidth/Height include the scroll container's padding, so subtract it
    // to get the real space the tree can occupy — otherwise "Fit" lands a touch
    // too large and still leaves a scrollbar.
    const cs = getComputedStyle(sc);
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const availW = Math.max(0, sc.clientWidth - padX);
    const availH = Math.max(0, sc.clientHeight - padY);
    setZoom(clampZoom(Math.min(1, availW / naturalW, availH / naturalH)));
  }, [zoom]);

  const byId = useMemo(() => {
    const m = new Map();
    members.forEach((x) => x && x.id && m.set(x.id, x));
    return m;
  }, [members]);

  // Build parent → children map. A member is a root when they have no
  // reportsTo, or it points at a member that no longer exists / at themselves.
  const { roots, childrenOf } = useMemo(() => {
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

    // Surface any members stuck in a pure cycle (A→B→A) so they still render
    // instead of vanishing: anything unreachable from a root becomes a root.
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
    return { roots: rootList, childrenOf };
  }, [members, byId]);

  const descendantsOf = (id) => {
    const acc = new Set();
    const stack = [...(childrenOf.get(id) || [])];
    while (stack.length) {
      const n = stack.pop();
      if (!n || acc.has(n.id)) continue;
      acc.add(n.id);
      (childrenOf.get(n.id) || []).forEach((c) => stack.push(c));
    }
    return acc;
  };

  const canDrop = (targetId) => {
    if (!isAdmin || !dragId) return false;
    if (targetId === dragId) return false;
    const dragged = byId.get(dragId);
    if (dragged && (dragged.reportsTo || null) === (targetId || null)) return false; // no change
    if (targetId && descendantsOf(dragId).has(targetId)) return false; // would create a cycle
    return true;
  };

  const finishDrop = (targetId) => {
    if (canDrop(targetId)) onReassign?.(dragId, targetId); // null target => top level
    setDragId(null);
    setOverId(null);
  };

  const totalPlaced = members.filter((m) => m && m.id).length;

  // `seen` tracks the ancestors on the current branch so a corrupt reportsTo
  // cycle (A→B→A) stops rather than recursing until the stack overflows and
  // takes down the whole page. A member can only have one parent, so a copy
  // per branch is correct and cheap at team sizes.
  const renderNode = (member, seen) => {
    if (seen.has(member.id)) return null;
    const nextSeen = new Set(seen).add(member.id);
    const kids = childrenOf.get(member.id) || [];
    const isDragging = dragId === member.id;
    const isValidTarget = canDrop(member.id);
    const isOver = overId === member.id && isValidTarget;
    return (
      <li key={member.id}>
        <div
          className={`org-node${isDragging ? ' org-node-dragging' : ''}${isOver ? ' org-node-over' : ''}`}
          role="button"
          tabIndex={0}
          draggable={isAdmin}
          onClick={() => onOpenProfile?.(member)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenProfile?.(member); } }}
          onDragStart={(e) => { setDragId(member.id); e.dataTransfer.effectAllowed = 'move'; }}
          onDragEnd={() => { setDragId(null); setOverId(null); }}
          onDragOver={(e) => { if (canDrop(member.id)) { e.preventDefault(); setOverId(member.id); } }}
          onDragLeave={() => setOverId((cur) => (cur === member.id ? null : cur))}
          onDrop={(e) => { e.preventDefault(); e.stopPropagation(); finishDrop(member.id); }}
          title={isAdmin ? 'Click to open profile · drag onto a manager to restructure' : 'Open profile'}
        >
          {isAdmin && <LuGripVertical className="org-node-grip" />}
          {member.avatar ? (
            <img src={member.avatar} alt={member.name} className="org-node-avatar" />
          ) : (
            <div className="org-node-avatar org-node-avatar-fallback">{getInitials(member.name)}</div>
          )}
          <div className="org-node-text">
            <div className="org-node-name">{member.name || 'Unnamed'}</div>
            {member.role && <div className="org-node-role">{member.role}</div>}
            <div className="org-node-meta">
              {member.department || 'General'}
              {kids.length > 0 && <span className="org-node-count"><LuUsers /> {kids.length}</span>}
            </div>
          </div>
        </div>
        {kids.length > 0 && <ul>{kids.map((k) => renderNode(k, nextSeen))}</ul>}
      </li>
    );
  };

  if (totalPlaced === 0) {
    return (
      <div className="org-empty">
        <LuUsers style={{ fontSize: '2rem', opacity: 0.4 }} />
        <h3>No team structure yet</h3>
        <p>Add members and set who they report to — the chart builds itself.</p>
      </div>
    );
  }

  return (
    <div className="org-board">
      <div className="org-board-bar">
        <span className="org-board-hint">
          {isAdmin
            ? 'Drag a person onto their manager to restructure. Everyone can view this chart.'
            : 'Team reporting structure. Click anyone to open their profile.'}
        </span>
        {isAdmin && dragId && (
          <div
            className={`org-root-drop${overId === 'ROOT' && canDrop(null) ? ' org-root-drop-over' : ''}`}
            onDragOver={(e) => { if (canDrop(null)) { e.preventDefault(); setOverId('ROOT'); } }}
            onDragLeave={() => setOverId((cur) => (cur === 'ROOT' ? null : cur))}
            onDrop={(e) => { e.preventDefault(); finishDrop(null); }}
          >
            ⬆ Drop here to make top-level (no manager)
          </div>
        )}
        <div className="org-zoom" role="group" aria-label="Zoom controls">
          <button
            type="button"
            className="org-zoom-btn"
            onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
            disabled={zoom <= ZOOM_MIN}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <LuZoomOut />
          </button>
          <button
            type="button"
            className="org-zoom-level"
            onClick={() => setZoom(1)}
            title="Reset to 100%"
            aria-label={`Zoom ${Math.round(zoom * 100)} percent, click to reset`}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="org-zoom-btn"
            onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
            disabled={zoom >= ZOOM_MAX}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <LuZoomIn />
          </button>
          <button
            type="button"
            className="org-zoom-btn org-zoom-fit"
            onClick={fitToView}
            title="Fit whole chart to screen"
            aria-label="Fit whole chart to screen"
          >
            <LuMaximize />
          </button>
        </div>
      </div>
      <div className="org-scroll" ref={scrollRef}>
        <div className="org-tree" ref={treeRef} style={{ zoom }}>
          <ul>{roots.map((r) => renderNode(r, new Set()))}</ul>
        </div>
      </div>
    </div>
  );
}
