// Chat inside a project or event (projects/{id}/messages, events/{id}/messages).
// Pure helpers shared by the chat UI, unread badges and tests.
import { givenName } from './names';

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
 * "@FirstName" / "@GivenName" (case-insensitive), longest names first so "@Ali Valiyev"
 * isn't read as "@Ali". Returns member ids, each once.
 */
export function findMentions(text, people = []) {
  const s = String(text || '').toLowerCase();
  if (!s.includes('@')) return [];
  const out = new Set();
  const fulls = people.map((p) => String(p.name || '').trim().toLowerCase());
  // Short forms: the first word and the given name ("Anvarova Shahnoza" →
  // "@Anvarova" and "@Shahnoza").
  const shortsOf = (full) => [...new Set([full.split(/\s+/)[0], givenName(full)])].filter((w) => w && w !== full);
  const candidates = [];
  people.forEach((p, i) => {
    const full = fulls[i];
    if (!full) return;
    candidates.push({ id: p.id, name: full });
    // "@Ali" for Ali Valiyev — only when no one else is called Ali (by a short
    // or full name), so a shared first name is never guessed.
    shortsOf(full).forEach((short) => {
      const shared = fulls.some((f, j) => j !== i && (f === short || shortsOf(f).includes(short)));
      if (!shared) candidates.push({ id: p.id, name: short });
    });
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

/**
 * How many new messages, for a badge: chatMeta.count (every message the server
 * counted) minus the count when this member last looked (chatSeenN). null when
 * it isn't known (seen before counts were remembered) — show a dot then.
 */
export function unreadCount(meta, seenN) {
  const total = Number(meta?.count);
  const seen = Number(seenN);
  if (!Number.isFinite(total) || seenN == null || !Number.isFinite(seen)) return null;
  return Math.max(0, total - seen);
}
/** A card's line: "3 new messages", or "New messages" when the count isn't known. */
export const newMessagesText = (v) => (typeof v === 'number' && v > 0 ? `${v} new message${v === 1 ? '' : 's'}` : 'New messages');
/** A badge's text: "3", "9+", or '' for "something new, count unknown". */
export const unreadLabel = (n) => (typeof n === 'number' && n > 0 ? (n > 9 ? '9+' : String(n)) : '');

/**
 * The reactions anyone can add — the same list, in the same order, as
 * isOwnReaction() in firestore.rules (a test compares them).
 */
export const REACTIONS = ['👍', '✅', '❤️', '😂', '🎉', '🙏'];

/**
 * A message's reactions as chips: [{ emoji, count, mine, who: [accountIds] }],
 * in REACTIONS order. `reactions` is { [accountId]: [emoji…] }.
 */
export function reactionSummary(reactions, myIds = []) {
  const by = new Map();
  Object.entries(reactions && typeof reactions === 'object' ? reactions : {}).forEach(([who, list]) => {
    (Array.isArray(list) ? list : []).forEach((e) => {
      if (!REACTIONS.includes(e)) return;
      if (!by.has(e)) by.set(e, []);
      by.get(e).push(who);
    });
  });
  return REACTIONS.filter((e) => by.has(e)).map((emoji) => {
    const who = by.get(emoji);
    return { emoji, count: who.length, mine: who.some((w) => myIds.includes(String(w))), who };
  });
}

/** Your reactions after tapping `emoji`: added, or taken back if you had it. */
export function toggleReaction(current, emoji) {
  const list = (Array.isArray(current) ? current : []).filter((e) => REACTIONS.includes(e));
  return list.includes(emoji) ? list.filter((e) => e !== emoji) : [...list, emoji].slice(0, REACTIONS.length);
}

/** What a reply quotes: the message's first words, or what it holds. */
export function replySnippet(m) {
  if (!m) return '';
  const text = String(m.text || '').replace(/\s+/g, ' ').trim();
  if (text) return text.length > 140 ? `${text.slice(0, 139).trimEnd()}…` : text;
  if (m.poll?.question) return `Poll: ${String(m.poll.question).slice(0, 120)}`;
  if (m.photo || m.photoPath) return 'Photo';
  return 'Message';
}
/** The replyTo stored on a new message (rules: isValidReplyTo). */
export const replyRef = (m) => ({ id: String(m.id), author: String(m.author || '').slice(0, 128), text: replySnippet(m).slice(0, 200) });

/**
 * Messages matching a search, newest first: every word must appear in the
 * text, the poll or the author's name (case and accents ignored).
 */
export function searchMessages(messages, query, nameOf = () => '') {
  const fold = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return (Array.isArray(messages) ? messages : []).filter((m) => {
    const hay = fold([m.text, m.poll?.question, ...(m.poll?.options || []), nameOf(m)].join(' '));
    return words.every((w) => hay.includes(w));
  }).reverse();
}

/** The chats a member belongs to among the loaded items (for unread stamps). */
export function myChatKeys(projects = [], events = [], user) {
  if (!user?.id) return [];
  const me = { ...user, isAdmin: false }; // admins open every chat, but only theirs count
  const keys = [];
  (Array.isArray(projects) ? projects : []).forEach((p) => { if (p?.id && isChatMember('projects', p, me)) keys.push(chatKey('projects', p.id)); });
  (Array.isArray(events) ? events : []).forEach((e) => { if (e?.id && isChatMember('events', e, me)) keys.push(chatKey('events', e.id)); });
  return keys.sort();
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

const sameDayAs = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
/** Do two times fall on the same (local) day? Where the chat puts a day divider. */
export const sameDay = (a, b) => !!a && !!b && sameDayAs(a, b);

/** "14:05" — a message's time, its day is in the divider above it. */
export const clockTime = (ms) => (ms ? new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');

/** The chat's day dividers: "Today", "Yesterday", "Mon 30 Nov", "Tue 3 Dec 2025" (other years). */
export function dayLabel(ms, now = Date.now()) {
  if (!ms) return '';
  if (sameDayAs(ms, now)) return 'Today';
  if (sameDayAs(ms, now - 864e5)) return 'Yesterday';
  const d = new Date(ms);
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date(now).getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('en-GB', opts).replace(',', '');
}

/** "Mon 30 Nov, 14:05" — a message's full time (hover). */
export const fullTime = (ms, now = Date.now()) => (ms ? `${dayLabel(ms, now)}, ${clockTime(ms)}` : '');

// http(s):// or www. links; trailing punctuation belongs to the sentence.
const LINK_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const TRAILING = /[.,!?;:'"’”»]+$/;

function trimLink(raw) {
  let url = raw.replace(TRAILING, '');
  // "(see https://x.com/a)" — the ")" closes the sentence, not the link.
  while (url.endsWith(')') && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) {
    url = url.slice(0, -1).replace(TRAILING, '');
  }
  return url;
}

/**
 * A message's text as pieces to render: plain text, links and @mentions.
 * `mentions`: [{ name, me }] for the people the message mentions (full and
 * first names both match, as findMentions accepts "@Ali"). Links only ever
 * get http(s) hrefs ("www." becomes https://), so nothing else can be clicked.
 */
export function messageParts(text, mentions = []) {
  const s = String(text || '');
  const pieces = [];
  let at = 0;
  for (const m of s.matchAll(LINK_RE)) {
    const url = trimLink(m[0]);
    if (!url || /^www\.$/i.test(url)) continue;
    if (m.index > at) pieces.push({ type: 'text', value: s.slice(at, m.index) });
    pieces.push({ type: 'link', value: url, href: /^www\./i.test(url) ? `https://${url}` : url });
    at = m.index + url.length;
  }
  if (at < s.length) pieces.push({ type: 'text', value: s.slice(at) });

  const names = new Map();
  mentions.forEach(({ name, me }) => {
    const full = String(name || '').trim();
    if (!full) return;
    [full, full.split(/\s+/)[0], givenName(full)].forEach((n) => {
      const key = n.toLowerCase();
      if (!names.has(key) || me) names.set(key, !!me);
    });
  });
  if (!names.size) return pieces;
  const alt = [...names.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`@(?:${alt})(?![\\p{L}\\p{N}])`, 'giu');
  return pieces.flatMap((p) => {
    if (p.type !== 'text') return [p];
    const out = [];
    let i = 0;
    for (const m of p.value.matchAll(re)) {
      if (m.index > i) out.push({ type: 'text', value: p.value.slice(i, m.index) });
      out.push({ type: 'mention', value: m[0], me: names.get(m[0].slice(1).toLowerCase()) === true });
      i = m.index + m[0].length;
    }
    if (i < p.value.length) out.push({ type: 'text', value: p.value.slice(i) });
    return out;
  });
}
