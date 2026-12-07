// Chat inside a project or event (projects/{id}/messages, events/{id}/messages).
// Pure helpers shared by the chat UI, unread badges and tests.

export const CHAT_KINDS = ['projects', 'events'];
export const MAX_TEXT = 2000;
// A chat photo is stored inside its message as a data URL, and every reader
// downloads it with the chat, so it's kept small: ~90 KB of JPEG. The rules
// allow a little more (firestore.rules, isValidChatMessage) for headroom.
export const PHOTO_MAX_CHARS = 120000;
// Messages loaded when a chat opens, and each "Load earlier messages" adds as many.
export const CHAT_PAGE = 50;

export const chatKey = (kind, id) => `${kind}_${id}`;

/**
 * Is `user` in this item's chat? Mirrors canUseChat() in firestore.rules
 * EXACTLY — uid/email only, no legacy name matching — because showing a chat
 * the rules then refuse to load would look broken. Admins are in every chat.
 */
export function isChatMember(kind, item, user) {
  if (!item || !user) return false;
  if (user.isAdmin === true) return true;
  const ids = [user.id, user.email].filter(Boolean);
  const is = (v) => v != null && ids.includes(v);
  const assigned = Array.isArray(item.assignedMembers) ? item.assignedMembers : [];
  const party = is(item.createdBy) || item.organizer === user.id || item.proposedBy === user.id
    || is(item.proposedTo) || assigned.some(is);
  const going = kind === 'events' && Array.isArray(item.going) && item.going.includes(user.id);
  return party || going;
}

/** The (non-archived) members in this chat, for @mentions. */
export function chatPeople(kind, item, members = []) {
  if (!item) return [];
  return members.filter((m) => m && m.id && (m.status || '') !== 'archived'
    && isChatMember(kind, item, { id: m.id, email: m.email }));
}

/**
 * Which of `people` are @mentioned in `text`? Matches "@Full Name" or
 * "@FirstName" (case-insensitive), longest names first so "@Ali Valiyev"
 * isn't read as "@Ali". Returns member ids, each once.
 */
export function findMentions(text, people = []) {
  const s = String(text || '').toLowerCase();
  if (!s.includes('@')) return [];
  const out = new Set();
  const fulls = people.map((p) => String(p.name || '').trim().toLowerCase());
  const firstOf = (full) => full.split(/\s+/)[0];
  const candidates = [];
  people.forEach((p, i) => {
    const full = fulls[i];
    if (!full) return;
    candidates.push({ id: p.id, name: full });
    // "@Ali" for Ali Valiyev — only when no one else is called Ali (by first
    // or full name), so a shared first name is never guessed.
    const first = firstOf(full);
    const shared = fulls.some((f, j) => j !== i && (f === first || firstOf(f) === first));
    if (first !== full && !shared) candidates.push({ id: p.id, name: first });
  });
  candidates.sort((a, b) => b.name.length - a.name.length);
  let rest = s;
  candidates.forEach(({ id, name }) => {
    const re = new RegExp(`@${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u');
    if (re.test(rest)) {
      out.add(id);
      rest = rest.replace(re, ' ');
    }
  });
  return [...out];
}

/** Has this chat got a message the user hasn't seen (and didn't write)? */
export function isUnread(meta, seenMs, uid) {
  if (!meta || !meta.lastAt) return false;
  const last = typeof meta.lastAt === 'number' ? meta.lastAt : meta.lastAt?.toMillis?.() ?? 0;
  return last > (Number(seenMs) || 0) && meta.lastBy !== uid;
}

/** "14:05" today, "Yesterday 14:05", else "3 Nov 14:05". */
export function formatMessageTime(ms, now = Date.now()) {
  if (!ms) return '';
  const d = new Date(ms);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = (x) => new Date(x).toDateString();
  if (day(ms) === day(now)) return time;
  if (day(ms) === day(now - 864e5)) return `Yesterday ${time}`;
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
}
