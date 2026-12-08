// Data health — what an admin should tidy in the team's records, found from the
// data the app already has (members, departments, projects, events, meetings). Pure: the
// Team page renders it and performs the fixes.
//
// Why each check matters:
// - department missing / not a department any more: the member drops out of
//   department pages, filters and staffing counts;
// - manager is a former member / no longer exists: their proposals can only be
//   approved by an admin (rules: proposedTo is pinned to reportsTo), and the org
//   chart loses a branch;
// - a person on a project, event or meeting by name (or an old id): the app
//   shows it to them, but the security rules match only the account id or
//   email, so they can't actually open or edit it (CLAUDE.md, "Legacy data
//   tolerance") — for a meeting, since meetings are private, they can't even
//   see it;
// - a proposal routed to a former member: only an admin can approve it now;
// - two records with one email: sign-in picks one, the other is a ghost;
// - no manager / no Telegram: informational (admins have no manager; the bot is
//   optional), so they never count towards the "to fix" total.

const lc = (s) => String(s ?? '').trim().toLowerCase();
const isArchived = (m) => lc(m?.status) === 'archived';
const nameOf = (m) => m?.name || m?.email || 'Unnamed member';
/** The id the security rules know a member by. */
export const accountId = (m) => m?.uid || m?.id;

const CLOSED = { projects: ['archived'], events: ['archived', 'cancelled', 'denied'], meetings: ['completed', 'cancelled', 'denied'] };
const ITEM_ROUTE = {
  projects: (x) => `/app/projects/${x.id}`,
  events: (x) => `/app/events?open=${x.id}`,
  meetings: (x) => `/app/meetings?open=${x.id}`,
};
const NOUN = { projects: 'Project', events: 'Event', meetings: 'Meeting' };
// Fields that name people, and whether the rules also accept an email there
// (firestore.rules isPartyTo / canSeeMeeting). proposedTo is left alone: it's
// pinned while proposed (invariant 5) — a stuck one shows under "Proposals
// nobody can approve" instead.
const PEOPLE_FIELDS = {
  projects: [['assignedMembers', true], ['createdBy', true], ['proposedBy', false]],
  events: [['assignedMembers', true], ['createdBy', true], ['organizer', false], ['proposedBy', false]],
  meetings: [['attendees', true], ['createdBy', true], ['organizer', false], ['proposedBy', false]],
};
const LIST_FIELDS = new Set(['assignedMembers', 'attendees']);

/**
 * @returns {{ groups: { id, tone, title, hint, counts, items: object[] }[], toFix: number }}
 *   Group items: { key, title, detail, member? (→ Edit), to? (→ Open), fix? ({ col, item, patch }) }.
 *   Only groups with items are returned; `toFix` sums the groups that count.
 */
export function dataHealth({ members = [], departments = [], projects = [], events = [], meetings = [] } = {}) {
  const all = members.filter((m) => m && m.id);
  const active = all.filter((m) => !isArchived(m) && String(m.name || '').trim());
  const byId = new Map(all.map((m) => [String(m.id), m]));
  const deptNames = new Set(departments.map((d) => lc(d?.name)).filter(Boolean));
  const groups = [];
  const add = (g) => g.items.length && groups.push(g);

  // 1. Department
  add({
    id: 'department', tone: 'warning', counts: true, title: 'No valid department',
    hint: 'They don’t show on department pages or in the staffing counts.',
    items: active.filter((m) => !lc(m.department) || (deptNames.size > 0 && !deptNames.has(lc(m.department)))).map((m) => ({
      key: `dept-${m.id}`, member: m, title: nameOf(m),
      detail: m.department ? `“${m.department}” isn’t a department any more` : 'No department set',
    })),
  });

  // 2. Manager is gone
  add({
    id: 'manager', tone: 'danger', counts: true, title: 'Reports to someone who has left',
    hint: 'Their proposals can only be approved by an admin until a new manager is set.',
    items: active.filter((m) => m.reportsTo && (!byId.has(String(m.reportsTo)) || isArchived(byId.get(String(m.reportsTo))))).map((m) => {
      const boss = byId.get(String(m.reportsTo));
      return { key: `mgr-${m.id}`, member: m, title: nameOf(m), detail: boss ? `Reports to ${nameOf(boss)}, a former member` : 'Reports to a record that no longer exists' };
    }),
  });

  // 3. People named on projects / events / meetings in a way the rules can't match
  const ids = new Map(); // identity → Set(member)
  const note = (k, m) => { if (!k) return; const key = lc(k); if (!ids.has(key)) ids.set(key, new Set()); ids.get(key).add(m); };
  all.forEach((m) => { note(m.id, m); note(m.uid, m); note(m.email, m); note(m.username, m); note(m.name, m); });
  const ruleIds = new Set(all.map(accountId).filter(Boolean).map(String));
  const emails = new Set(all.map((m) => lc(m.email)).filter(Boolean));
  const refItems = [];
  [['projects', projects], ['events', events], ['meetings', meetings]].forEach(([col, list]) => list.forEach((x) => {
    if (!x?.id || CLOSED[col].includes(lc(x.status))) return;
    const problems = [];
    const patch = {};
    let fixable = true;
    PEOPLE_FIELDS[col].forEach(([field, emailOk]) => {
      const raw = x[field];
      const isList = LIST_FIELDS.has(field);
      const refs = isList ? (Array.isArray(raw) ? raw : []) : (raw ? [raw] : []);
      let changed = false;
      const next = refs.map((r) => {
        const s = String(r);
        if (ruleIds.has(s) || (emailOk && emails.has(lc(s)))) return r;
        const found = [...(ids.get(lc(s)) || [])];
        if (found.length === 1) {
          problems.push(`${nameOf(found[0])} is listed by ${s.includes('@') ? 'email' : lc(s) === lc(found[0].name) ? 'name' : 'an old id'}`);
          changed = true;
          return accountId(found[0]);
        }
        problems.push(found.length > 1 ? `“${s}” could be ${found.length} people` : `“${s}” isn’t anyone on the team`);
        fixable = false;
        return r;
      });
      if (changed) patch[field] = isList ? [...new Set(next)] : next[0];
    });
    if (problems.length) {
      refItems.push({
        key: `ref-${col}-${x.id}`, title: x.title || NOUN[col], detail: problems.join(' · '),
        to: ITEM_ROUTE[col](x), fix: fixable && Object.keys(patch).length ? { col, item: x, patch } : undefined,
      });
    }
  }));
  add({
    id: 'references', tone: 'warning', counts: true, title: 'People who can’t open their own projects, events or meetings',
    hint: 'They’re listed by name or an old id, which the security rules don’t accept. Fix swaps in their account.',
    items: refItems,
  });

  // 4. Proposals waiting on a former member
  const stuck = [];
  [['projects', projects], ['events', events], ['meetings', meetings]].forEach(([col, list]) => list.forEach((x) => {
    if (!x?.id || lc(x.status) !== 'proposed' || !x.proposedTo) return;
    const to = all.find((m) => String(m.id) === String(x.proposedTo) || String(m.uid) === String(x.proposedTo) || lc(m.email) === lc(x.proposedTo));
    if (to && !isArchived(to)) return;
    stuck.push({ key: `stuck-${col}-${x.id}`, title: x.title || 'Proposal', detail: to ? `Waiting for ${nameOf(to)}, a former member — approve or deny it yourself` : 'Waiting for someone no longer in the team — approve or deny it yourself', to: ITEM_ROUTE[col](x) });
  }));
  add({ id: 'stuck', tone: 'danger', counts: true, title: 'Proposals nobody can approve', hint: 'Only an admin can decide these now.', items: stuck });

  // 5. Duplicate records (same email)
  const byEmail = new Map();
  active.forEach((m) => { const e = lc(m.email); if (e) byEmail.set(e, [...(byEmail.get(e) || []), m]); });
  add({
    id: 'duplicates', tone: 'warning', counts: true, title: 'Two records with one email',
    hint: 'Sign-in uses one of them; archive the other after copying anything it has.',
    items: [...byEmail.values()].filter((l) => l.length > 1).flatMap((l) => l.map((m) => ({
      key: `dup-${m.id}`, member: m, title: nameOf(m), detail: `Same email as ${l.filter((o) => o !== m).map(nameOf).join(', ')}`,
    }))),
  });

  // 6. Informational
  add({
    id: 'noManager', tone: 'neutral', counts: false, title: 'No manager set',
    hint: 'Their proposals go straight to the admins. Fine for the top of the team.',
    items: active.filter((m) => !m.reportsTo && m.isAdmin !== true).map((m) => ({ key: `nomgr-${m.id}`, member: m, title: nameOf(m), detail: m.role || m.department || '' })),
  });
  add({
    id: 'telegram', tone: 'info', counts: false, title: 'Not on Telegram',
    hint: 'They miss the bot’s reminders and news. Send them a link to connect.',
    items: active.filter((m) => !m.telegramChatId).map((m) => ({ key: `tg-${m.id}`, member: m, telegram: true, title: nameOf(m), detail: m.department || '' })),
  });

  return { groups, toFix: groups.filter((g) => g.counts).reduce((n, g) => n + g.items.length, 0) };
}
