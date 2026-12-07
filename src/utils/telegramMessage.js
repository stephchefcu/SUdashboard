// Pure, framework-free builder for the Telegram notices the app sends on a
// CRUD action. Extracted from DataContext so the message text — the part users
// actually read — lives in one unit-tested place instead of being inlined in
// the data hub. Only pure imports: it stays trivially testable and can be
// dry-rendered without pulling in React or Firebase.
//
// The bot sends with parse_mode "HTML" and the Cloud Function's sanitiser keeps
// only a small tag whitelist (b/strong/i/em/u/s/code/pre) — NOT <a>, so links
// here are BARE URLs (Telegram auto-links them and they show their true
// destination; a disguised <a href> would be stripped). Everything dynamic is
// HTML-escaped: an unescaped <, & or > makes Telegram reject the whole message
// and the notification silently fails.
import { givenName } from './names';

// Production dashboard. Hard-coded rather than read from window.location so a
// message composed in dev/preview still deep-links members to the real app.
export const SU_SITE_URL = 'https://su-dashboard-e7250.web.app';

// Which dashboard section each collection's notice should open.
const DASH_ROUTE = {
  projects: '/app/projects',
  events: '/app/events',
  meetings: '/app/meetings',
  announcements: '/app/announcements',
  suggestions: '/app/suggestions',
};

/** Escape the three characters that break Telegram's HTML parse mode. */
export const escTg = (s) =>
  String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/** Join the non-empty fragments with a middot. Fragments must already be escaped. */
const meta = (parts) => parts.filter(Boolean).join(' · ');

/** Collapse whitespace, truncate to n chars, THEN escape — for free-text previews. */
const preview = (s, n = 160) => {
  const str = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (!str) return '';
  return escTg(str.length > n ? `${str.slice(0, n).trimEnd()}…` : str);
};

/**
 * The exact page for one item: a project's own page, or the section with
 * ?open=<id> (Events / Meetings / Announcements open or scroll to it).
 * Without an id (or for something deleted), the section itself.
 */
export function itemRoute(colName, id) {
  const base = DASH_ROUTE[colName] || '/app';
  if (!id || !DASH_ROUTE[colName] || colName === 'suggestions') return base;
  return colName === 'projects' ? `${base}/${encodeURIComponent(id)}` : `${base}?open=${encodeURIComponent(id)}`;
}

/** The bold call-to-action + deep link that ends every notice. */
export const dashboardFooter = (colName, id = null) =>
  `\n\n🔗 <b>Open in dashboard</b>\n${SU_SITE_URL}${itemRoute(colName, id)}`;

// What counts as news when an item is edited (the server's CHANGE_FIELDS in
// functions/notices.js — keep them in step). Descriptions, notes, progress and
// RSVPs aren't news: editing only those sends nothing.
const CHANGE_FIELDS = {
  projects: ['title', 'status', 'priority', 'dueDate'],
  events: ['title', 'status', 'date', 'time', 'endTime', 'location', 'city', 'branch'],
  meetings: ['title', 'status', 'date', 'startTime', 'endTime', 'location'],
  announcements: ['title', 'status'],
};
const PEOPLE_FIELD = { projects: 'assignedMembers', events: 'assignedMembers', meetings: 'attendees' };

/**
 * What changed between the stored item and the saved one, for the bot to say
 * ("Due date: 16 Nov → 18 Nov"). Raw values; the server formats them for each
 * reader. People are ids: [{ field: 'people', added, removed }].
 */
export function describeChanges(colName, before = {}, after = {}) {
  const fields = CHANGE_FIELDS[colName];
  if (!fields) return [];
  const norm = (v) => (v == null ? '' : String(v).trim());
  const out = fields
    .filter((f) => norm(before?.[f]) !== norm(after?.[f]))
    .map((f) => ({ field: f, from: norm(before?.[f]).slice(0, 200), to: norm(after?.[f]).slice(0, 200) }));
  const pf = PEOPLE_FIELD[colName];
  if (pf) {
    const list = (v) => (Array.isArray(v) ? v.filter(Boolean).map(String) : []);
    const a = list(before?.[pf]);
    const b = list(after?.[pf]);
    const added = b.filter((x) => !a.includes(x)).slice(0, 30);
    const removed = a.filter((x) => !b.includes(x)).slice(0, 30);
    if (added.length || removed.length) out.push({ field: 'people', added, removed });
  }
  return out;
}

/**
 * Build a targeted Telegram notice for a CRUD action, or null for collections
 * we don't announce.
 *
 * Returns `{ text, recipientIds, audience }`:
 *  - text:         HTML (parse_mode) message body, ending in the dashboard link.
 *  - recipientIds: the people involved (assignees/attendees/organizer/proposer/
 *                  routed manager) who should get a personal DM.
 *  - audience:     'admins' (every admin also gets it) or 'all' (everyone).
 * The Cloud Function skips the actor themselves and validates a non-admin's
 * recipientIds against the item's real participants.
 *
 * @param {string} colName  Firestore collection the item belongs to.
 * @param {Object} item     The saved document (all fields available here).
 * @param {'created'|'updated'|'deleted'} action
 */
export function buildTelegramNotice(colName, item = {}, action = 'updated') {
  const t = escTg(item.title || item.name || item.topic || 'item');
  const linkId = action === 'deleted' ? null : item.id;
  const ids = (arr) => arr.filter(Boolean);
  const status = (item.status || '').toLowerCase();

  switch (colName) {
    case 'projects': {
      const detail = meta([
        // 'proposed' is already said by the "Awaiting approval" line below.
        item.status && status !== 'proposed' ? `Status: ${escTg(item.status)}` : '',
        item.priority ? `Priority: ${escTg(item.priority)}` : '',
        item.dueDate ? `Due ${escTg(item.dueDate)}` : '',
      ]);
      const assigned = Array.isArray(item.assignedMembers) ? item.assignedMembers.filter(Boolean).length : 0;
      const lines = [
        status === 'proposed'
          ? `📋 <b>Project proposal:</b> ${t}\n⏳ Awaiting approval`
          : `📋 <b>Project ${escTg(action)}:</b> ${t}`,
        detail,
        assigned ? `👥 ${assigned} member${assigned > 1 ? 's' : ''} assigned` : '',
      ];
      return {
        text: lines.filter(Boolean).join('\n') + dashboardFooter('projects', linkId),
        recipientIds: ids([...(item.assignedMembers || []), item.proposedBy, item.proposedTo]),
        audience: 'admins',
      };
    }

    case 'events': {
      const when = meta([
        item.date ? `🗓 ${escTg(item.date)}` : '',
        item.time ? `${escTg(item.time)}${item.endTime ? `–${escTg(item.endTime)}` : ''}` : '',
      ]);
      const where = meta([
        item.city ? escTg(item.city) : '',
        item.branch ? escTg(item.branch) : '',
        !item.city && !item.branch && item.location ? escTg(item.location) : '',
      ]);
      const lines = [
        status === 'proposed'
          ? `📅 <b>Event proposal:</b> ${t}\n⏳ Awaiting approval`
          : `📅 <b>Event ${escTg(action)}:</b> ${t}`,
        when,
        where ? `📍 ${where}` : '',
      ];
      return {
        text: lines.filter(Boolean).join('\n') + dashboardFooter('events', linkId),
        recipientIds: ids([...(item.assignedMembers || []), item.organizer, item.proposedBy, item.proposedTo]),
        audience: 'admins',
      };
    }

    case 'meetings': {
      const when = meta([
        item.date ? `🗓 ${escTg(item.date)}` : '',
        item.startTime ? `${escTg(item.startTime)}${item.endTime ? `–${escTg(item.endTime)}` : ''}` : '',
      ]);
      const attendees = Array.isArray(item.attendees) ? item.attendees.filter(Boolean).length : 0;
      const lines = [
        status === 'proposed'
          ? `🕒 <b>Meeting proposal:</b> ${t}\n⏳ Awaiting approval`
          : `🕒 <b>Meeting ${escTg(action)}:</b> ${t}`,
        when,
        item.location ? `📍 ${escTg(item.location)}` : '',
        attendees ? `👥 ${attendees} attending` : '',
      ];
      return {
        text: lines.filter(Boolean).join('\n') + dashboardFooter('meetings', linkId),
        recipientIds: ids([...(item.attendees || []), item.organizer, item.proposedBy, item.proposedTo]),
        audience: 'admins',
      };
    }

    case 'announcements': {
      const body = preview(item.content || item.message);
      if (status === 'proposed') {
        const lines = [`📣 <b>Announcement proposal:</b> ${t}`, '⏳ Awaiting approval', body ? `“${body}”` : ''];
        return { text: lines.filter(Boolean).join('\n') + dashboardFooter('announcements', linkId), recipientIds: ids([item.proposedBy]), audience: 'admins' };
      }
      if (status === 'denied') {
        return { text: `📣 <b>Announcement not approved:</b> ${t}` + dashboardFooter('announcements', linkId), recipientIds: ids([item.proposedBy]), audience: 'admins' };
      }
      const lines = [`📣 <b>New announcement:</b> ${t}`, body ? `“${body}”` : ''];
      return { text: lines.filter(Boolean).join('\n') + dashboardFooter('announcements', linkId), recipientIds: [], audience: 'all' };
    }

    // members / departments / eventTypes are routine config or profile edits —
    // deliberately NOT announced, to keep admins' Telegram from getting noisy.
    // (New registrations are announced separately via notifyNewRegistration.)
    case 'suggestions': {
      const body = preview(item.message || item.description);
      const lines = [`💡 <b>New suggestion:</b> ${t}`, body ? `“${body}”` : ''];
      return { text: lines.filter(Boolean).join('\n') + dashboardFooter('suggestions'), recipientIds: [], audience: 'admins' };
    }

    default:
      return null;
  }
}

/**
 * Notice for "a member joined this project" (self-service Join). Goes to the
 * project's existing people — its lead/creator and assignees — not to admins:
 * it's team news, and admins would drown in it.
 */
export function buildJoinNotice(project = {}, memberName = 'Someone') {
  const ids = [...(project.assignedMembers || []), project.createdBy, project.proposedBy].filter(Boolean);
  return {
    text: `🙋 <b>${escTg(memberName)}</b> joined project <b>${escTg(project.title || 'a project')}</b>` + dashboardFooter('projects', project.id),
    recipientIds: Array.from(new Set(ids)),
  };
}

/**
 * A friendly "we miss you" nudge an admin can send from Analytics → Member
 * activity to a member who hasn't opened the dashboard in a while.
 */
export function buildNudgeText(name = '') {
  const first = givenName(name);
  return `👋 Hi${first ? ` <b>${escTg(first)}</b>` : ''}! It's been a while since you opened the SU dashboard.\n`
    + `There are events coming up and projects looking for people — and you can now join a project or say "I'm going" in one tap.`
    + `\n\n🔗 <b>Open in dashboard</b>\n${SU_SITE_URL}/app`;
}
