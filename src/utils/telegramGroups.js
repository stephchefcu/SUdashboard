// What a department Telegram group can get — the dashboard's copy of POSTS in
// functions/groups.js (a unit test keeps the keys in step). Missing = on.
export const GROUP_POSTS = [
  { key: 'events', label: 'New events', hint: 'With an “I’m going” button.' },
  { key: 'eventday', label: 'Event-day reminder', hint: '8:00 on the day — with “I’m going” and how many are going.' },
  { key: 'projects', label: 'New projects', hint: 'Live projects the department’s people are on.' },
  { key: 'meetings', label: 'Department meetings', hint: 'Meetings of 3 or more — never a one-to-one.' },
  { key: 'announcements', label: 'Admin notices', hint: 'Dashboard notices an admin sends to Telegram.' },
  { key: 'morning', label: 'Morning summary', hint: '8:00 — tasks due, today’s meetings and events. Off unless switched on; not on Mondays with the digest on.', off: true },
  { key: 'digest', label: 'Weekly digest', hint: 'Monday 8:00 — the week ahead.' },
  { key: 'deadlines', label: 'Deadlines on Thursday', hint: 'What’s due next week — task names only; the head gets who has what.' },
  { key: 'wins', label: 'Friday wins', hint: 'Friday 17:00 — tasks done, projects finished, events held, and the week’s thank-yous.' },
  { key: 'celebrations', label: 'Birthdays', hint: 'Names only — no dates or contact details.' },
];

export const GROUP_LANGS = [
  { value: 'en', label: 'English' },
  { value: 'uz', label: 'O‘zbekcha' },
  { value: 'ru', label: 'Русский' },
];

/** A stored true/false wins; missing = on, except the kinds marked `off` (the bot's OFF_BY_DEFAULT). */
export const postOn = (group, key) => {
  const v = group && group.posts ? group.posts[key] : undefined;
  return typeof v === 'boolean' ? v : !GROUP_POSTS.some((p) => p.key === key && p.off);
};
