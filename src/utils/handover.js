// End-of-term handover (Settings → End of term → /app/handover). Pure helpers:
// the term summary, what "archive finished work" would change, and what
// "pass on a role" would change. The page shows the plan before applying it.

const inRange = (ymd, from, to) => !!ymd && (!from || ymd >= from) && (!to || ymd <= to);
const day = (v) => String(v || '').slice(0, 10);
const active = (m) => m && (m.status || '') !== 'archived';

/** Summary of a term (dates as YYYY-MM-DD, inclusive). */
export function termSummary({ projects = [], events = [], meetings = [], members = [], kudos = [], from, to }) {
  const completedProjects = projects.filter((p) => p && ['done', 'archived'].includes(String(p.status || '').toLowerCase())
    && inRange(day(p.completedAt || p.dueDate || p.createdAt), from, to));
  const heldEvents = events.filter((e) => e && !['proposed', 'denied', 'cancelled'].includes(String(e.status || '').toLowerCase())
    && inRange(day(e.date), from, to) && (!to || day(e.date) <= to));
  const heldMeetings = meetings.filter((m) => m && String(m.status || '').toLowerCase() === 'completed' && inRange(day(m.date), from, to));
  const joined = members.filter((m) => active(m) && inRange(day(m.joinDate), from, to));
  const termKudos = kudos.filter((k) => k && inRange(new Date(k.createdAt || 0).toISOString().slice(0, 10), from, to));
  const counts = new Map();
  termKudos.forEach((k) => counts.set(k.to, (counts.get(k.to) || 0) + 1));
  const mostThanked = [...counts.entries()]
    .map(([id, n]) => ({ member: members.find((m) => m && m.id === id), count: n }))
    .filter((x) => x.member && active(x.member))
    .sort((a, b) => b.count - a.count || String(a.member.name).localeCompare(String(b.member.name)))
    .slice(0, 5);
  return {
    completedProjects, heldEvents, heldMeetings, joined, mostThanked,
    totals: {
      members: members.filter(active).length,
      joined: joined.length,
      projects: completedProjects.length,
      events: heldEvents.length,
      meetings: heldMeetings.length,
      thanks: termKudos.length,
    },
  };
}

/**
 * What "archive finished work" would change, as [{ col, item, status }]:
 * done projects → archived; past events still open → archived; past meetings
 * still upcoming → completed. Proposals and cancelled things are left alone.
 */
export function archivePlan({ projects = [], events = [], meetings = [], today }) {
  const out = [];
  projects.forEach((p) => {
    if (p && String(p.status || '').toLowerCase() === 'done') out.push({ col: 'projects', item: p, status: 'archived' });
  });
  events.forEach((e) => {
    const s = String(e?.status || 'upcoming').toLowerCase();
    if (e && e.date && e.date < today && !['archived', 'proposed', 'denied', 'cancelled', 'completed'].includes(s)) out.push({ col: 'events', item: e, status: 'archived' });
  });
  meetings.forEach((m) => {
    const s = String(m?.status || 'upcoming').toLowerCase();
    if (m && m.date && m.date < today && s === 'upcoming') out.push({ col: 'meetings', item: m, status: 'completed' });
  });
  return out;
}

/**
 * Passing a role from `outgoing` to `incoming` (member objects), as member
 * updates [{ ...member, changed fields }]:
 *  - incoming takes outgoing's role title (and, if takePlace, their manager);
 *  - everyone who reported to outgoing now reports to incoming;
 *  - outgoing becomes `newOutgoingRole` (e.g. "Member") unless left blank.
 * Admin rights are separate (claims): granted with promoteToAdmin, never here.
 */
export function rolePassPlan(members = [], outgoing, incoming, { takePlace = true, newOutgoingRole = 'Member' } = {}) {
  if (!outgoing || !incoming || outgoing.id === incoming.id) return [];
  const updates = new Map();
  const upd = (m, fields) => updates.set(m.id, { ...(updates.get(m.id) || m), ...fields });
  upd(incoming, {
    role: outgoing.role || incoming.role || 'Member',
    ...(takePlace && outgoing.reportsTo !== incoming.id ? { reportsTo: outgoing.reportsTo || null } : {}),
  });
  members.forEach((m) => {
    if (m && active(m) && m.reportsTo === outgoing.id && m.id !== incoming.id) upd(m, { reportsTo: incoming.id });
  });
  if (newOutgoingRole) upd(outgoing, { role: newOutgoingRole, ...(takePlace ? { reportsTo: incoming.id } : {}) });
  return [...updates.values()];
}
