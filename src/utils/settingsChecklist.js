// Settings' "To set up" list: what's missing or broken in the setup, worked out
// from data the app already loads (members, departments, settings) plus the
// department groups' mirror (tgGroupInfo). Pure, unit-tested
// (settingsChecklist.test.js); Settings.jsx shows it above its tabs, with each
// item's count on its tab.
//
// Each item: { key, tab, card, tone: 'warning' | 'info', title, detail }
//   tab   the Settings tab that fixes it; card: that card's heading.
// "warning" = something doesn't work until it's fixed; "info" = worth doing.

import { sameName } from './settingsLists';

const isActive = (m) => !!m && !!m.name && (m.status || '') !== 'archived';
const listOf = (settings, kind) => {
  const v = settings?.registration?.[kind] || settings?.[kind];
  return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : [];
};

/**
 * groups: the tgGroupInfo docs, or null while they load (then no group items).
 */
export function settingsChecklist({ members = [], departments = [], settings = {}, groups = null } = {}) {
  const items = [];
  const active = members.filter(isActive);
  const depts = departments.filter((d) => d && d.name);

  // The sign-up form can't be completed with an empty list.
  if (depts.length === 0) {
    items.push({ key: 'no-depts', tab: 'organisation', card: 'Departments', tone: 'warning',
      title: 'No departments yet', detail: 'The sign-up form has no department to choose.' });
  }
  for (const [kind, card, what] of [['cities', 'Cities', 'city'], ['branches', 'Branches and campuses', 'campus']]) {
    if (listOf(settings, kind).length === 0) {
      items.push({ key: `no-${kind}`, tab: 'organisation', card, tone: 'warning',
        title: `No ${kind === 'cities' ? 'cities' : 'campuses'} in the sign-up form`, detail: `New members can’t pick a ${what}.` });
    }
  }

  // Heads: a department with people needs one, and the head needs Telegram for the group.
  const byId = (id) => members.find((m) => m && (String(m.id) === String(id) || (m.uid && String(m.uid) === String(id))));
  const groupFor = (d) => (groups || []).some((g) => g && g.kind !== 'su' && g.deptId === d.id);
  for (const d of depts) {
    const people = active.filter((m) => sameName(m.department, d.name)).length;
    if (!d.headId) {
      if (people > 0) {
        items.push({ key: `head-${d.id || d.name}`, tab: 'organisation', card: 'Departments', tone: 'warning',
          title: `${d.name} has no head`, detail: 'The head sets up the department’s Telegram group and gets its weekly deadlines.' });
      }
      continue;
    }
    const head = byId(d.headId);
    if (!isActive(head)) {
      items.push({ key: `head-left-${d.id}`, tab: 'organisation', card: 'Departments', tone: 'warning',
        title: `${d.name}’s head has left`, detail: `${head?.name || 'They'} ${head ? 'is' : 'are'} no longer a member — pick a new head.` });
      continue;
    }
    if (!head.telegramChatId) {
      items.push({ key: `head-tg-${d.id}`, tab: 'organisation', card: 'Departments', tone: 'info',
        title: `${head.name} heads ${d.name} but isn’t on Telegram`, detail: 'They can’t set up the department’s Telegram group until they connect it.' });
    } else if (groups && !groupFor(d)) {
      items.push({ key: `group-${d.id}`, tab: 'telegram', card: 'Department Telegram groups', tone: 'info',
        title: `${d.name} has no Telegram group`, detail: `Add the bot to the department’s group; ${head.name} finishes the setup there.` });
    }
  }

  if (settings?.telegramGroup?.linked !== true) {
    items.push({ key: 'su-group', tab: 'telegram', card: 'Telegram group', tone: 'info',
      title: 'The SU’s Telegram group isn’t linked', detail: 'New events and admin notices could be posted there too.' });
  }

  // Warnings first, then in the order above.
  return items.map((it, i) => ({ it, i }))
    .sort((a, b) => (a.it.tone === b.it.tone ? a.i - b.i : a.it.tone === 'warning' ? -1 : 1))
    .map(({ it }) => it);
}

/** { organisation: 2, telegram: 1, … } — for the tabs' badges. */
export const countByTab = (items) => (items || []).reduce((acc, it) => ({ ...acc, [it.tab]: (acc[it.tab] || 0) + 1 }), {});
