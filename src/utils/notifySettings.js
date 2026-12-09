// Telegram notification settings — the client twin of NOTIFY_KINDS / wants()
// in functions/telegramBot.js (keep the keys in step). Stored on the member doc:
// `notify.<key> === false` turns one off (missing = on); the morning message
// keeps its own field, `morningBrief`. Approvals, things assigned to you and
// (for admins) applications always come — they aren't a setting.
export const NOTIFY_KINDS = [
  { key: 'events', label: 'New events', hint: 'When an event is published' },
  { key: 'announcements', label: 'Notices from admins', hint: 'When an admin sends a dashboard notice to Telegram' },
  { key: 'chats', label: 'Chat messages', hint: 'New messages in your chats. @mentions always come' },
  { key: 'reminders', label: 'Reminders and meeting notes', hint: 'Meetings tomorrow, events in 2 hours, tasks due, minutes' },
  { key: 'digest', label: 'Weekly digest and monthly highlights', hint: 'Sunday summary and the 1st-of-the-month post' },
  { key: 'social', label: 'Thanks and birthdays', hint: 'When someone thanks you, and birthdays in your department' },
  { key: 'morning', label: 'Morning message at 8:00', hint: 'Your day: what’s due and on. Only when there is something' },
];

export function wantsNotify(member, key) {
  if (!member) return false;
  if (key === 'morning') return member.morningBrief !== false;
  return !(member.notify && member.notify[key] === false);
}

/** The member with one setting switched to `on`. */
export function withNotify(member, key, on) {
  if (key === 'morning') return { ...member, morningBrief: on };
  return { ...member, notify: { ...(member.notify || {}), [key]: on } };
}

/** The bot's languages (members.lang; missing = English) — the twin of LANGS in functions/i18n.js. */
export const BOT_LANGS = [
  { value: 'en', label: 'English' },
  { value: 'uz', label: 'O‘zbekcha' },
  { value: 'ru', label: 'Русский' },
];
