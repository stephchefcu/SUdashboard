// How busy people already are, shown when picking a project's team ("· 3
// projects" after a name). A hint only — nobody is blocked. Pure.
import { isAssignedMember } from './permissions';

const CLOSED = ['done', 'archived', 'denied', 'cancelled', 'proposed'];
const open = (p) => p && !CLOSED.includes(String(p.status || '').toLowerCase());

/**
 * Map of member id → how many open (live, unfinished) projects they're on,
 * leaving out `exceptId` (the project being edited). Members on none are absent.
 * Only projects loaded count; open ones always are (see liveWindow).
 */
export function openProjectCounts(projects = [], members = [], exceptId = null) {
  const live = projects.filter((p) => open(p) && p.id !== exceptId);
  const counts = new Map();
  members.forEach((m) => {
    if (!m?.id) return;
    const n = live.filter((p) => isAssignedMember(p, m)).length;
    if (n) counts.set(m.id, n);
  });
  return counts;
}

/** "1 project" / "3 projects", or '' for none. */
export const loadText = (n) => (n ? `${n} project${n === 1 ? '' : 's'}` : '');
