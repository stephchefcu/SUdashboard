// "By the numbers" on a member profile. Pure: everything is counted from data
// the profile already has (events, projects, meetings, kudos) plus the
// member's own tasks. Only uid matches count (no legacy name matching), so a
// number never claims more than the records show.

const tashkentToday = (now) => new Date(now + 5 * 3600e3).toISOString().slice(0, 10);
const lc = (s) => String(s || '').toLowerCase();
const has = (list, id) => Array.isArray(list) && list.includes(id);

/**
 * { eventsAttended, projects, projectsFinished, tasksDone, meetings, thanks,
 *   yearsInSu } for `member`.
 * - an event counts once it's held: archived/completed, or its date is past,
 *   and the member said "I'm going" or organised it; cancelled/proposed never;
 * - projects: ones they're assigned to (live or finished); finished = done/archived;
 * - meetings: completed ones they were an attendee of.
 */
export function memberStats(member, { events = [], projects = [], meetings = [], kudos = [], tasks = [] } = {}, now = Date.now()) {
  const id = member?.id;
  if (!id) return null;
  const today = tashkentToday(now);
  const eventsAttended = events.filter((e) => {
    const s = lc(e.status || 'upcoming');
    if (['proposed', 'denied', 'cancelled'].includes(s)) return false;
    const held = s === 'archived' || s === 'completed' || (!!e.date && e.date < today);
    return held && (has(e.going, id) || e.organizer === id);
  }).length;
  const mine = projects.filter((p) => !['proposed', 'denied'].includes(lc(p.status)) && has(p.assignedMembers, id));
  const projectsFinished = mine.filter((p) => ['done', 'archived'].includes(lc(p.status))).length;
  const tasksDone = tasks.filter((t) => t.assignedTo === id && lc(t.status) === 'done').length;
  const meetingsAttended = meetings.filter((m) => lc(m.status) === 'completed' && has(m.attendees, id)).length;
  const thanks = kudos.filter((k) => k.to === id).length;
  const j = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(member.joinDate || ''));
  let yearsInSu = null;
  if (j) {
    const [y, m, d] = today.split('-').map(Number);
    yearsInSu = y - Number(j[1]) - ((m < Number(j[2]) || (m === Number(j[2]) && d < Number(j[3]))) ? 1 : 0);
    if (yearsInSu < 0) yearsInSu = 0;
  }
  return { eventsAttended, projects: mine.length, projectsFinished, tasksDone, meetings: meetingsAttended, thanks, yearsInSu };
}
