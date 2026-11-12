// Pure helpers behind Analytics' "Members by department" and "Recent activity"
// panels (moved off the Overview to keep that page about the member's own work).
import { isArchivedMember } from './helpers';

const NOT_PUBLIC = ['proposed', 'denied'];
const isPublic = (x) => !NOT_PUBLIC.includes(String(x?.status || '').toLowerCase());

/**
 * Active members per department: every configured department (even at 0) plus
 * any department a member names that isn't configured. Largest first.
 */
export function departmentStaffing(departments = [], members = []) {
  const counts = new Map();
  (Array.isArray(departments) ? departments : []).forEach((d) => d?.name && counts.set(d.name, 0));
  (Array.isArray(members) ? members : []).forEach((m) => {
    if (m && m.department && !isArchivedMember(m)) counts.set(m.department, (counts.get(m.department) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * The latest things that happened, newest first: members joining, projects
 * starting, announcements, events. Leaves out former (archived) members and
 * anything still waiting for approval or denied.
 */
export function recentActivity({ members = [], projects = [], announcements = [], events = [] } = {}, limit = 8) {
  const active = (Array.isArray(members) ? members : []).filter((m) => m && !isArchivedMember(m));
  const nameOf = (id) => active.find((m) => m.id === id)?.name;
  const list = [];
  active.forEach((m) => m.joinDate && list.push({ type: 'member', title: 'New member joined', description: `${m.name} joined ${m.department || 'the team'}${m.role ? ` as ${m.role}` : ''}.`, date: m.joinDate }));
  (Array.isArray(projects) ? projects : []).filter((p) => p && isPublic(p)).forEach((p) => p.createdAt && list.push({ type: 'project', title: 'Project started', description: `“${p.title}”`, date: p.createdAt }));
  (Array.isArray(announcements) ? announcements : []).filter((a) => a && isPublic(a)).forEach((a) => a.date && list.push({ type: 'announcement', title: 'Announcement', description: `“${a.title}”${nameOf(a.author) ? ` by ${nameOf(a.author)}` : ''}`, date: a.date }));
  (Array.isArray(events) ? events : []).filter((e) => e && isPublic(e)).forEach((e) => e.date && list.push({ type: 'event', title: 'Event', description: `“${e.title}”${e.location ? ` at ${e.location}` : ''}`, date: e.date }));
  return list
    .filter((x) => !Number.isNaN(new Date(x.date).getTime()))
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, limit);
}
