// What a department Telegram group can get — the dashboard's copy of POSTS in
// functions/groups.js (a unit test keeps the keys in step). Missing = on.
export const GROUP_POSTS = [
  { key: 'events', label: 'New events', hint: 'With an “I’m going” button.' },
  { key: 'projects', label: 'New projects', hint: 'Live projects the department’s people are on.' },
  { key: 'meetings', label: 'Department meetings', hint: 'Meetings of 3 or more — never a one-to-one.' },
  { key: 'announcements', label: 'Admin notices', hint: 'Dashboard notices an admin sends to Telegram.' },
  { key: 'morning', label: 'Morning summary', hint: '8:00 — tasks due, today’s meetings and events.' },
  { key: 'digest', label: 'Weekly digest', hint: 'Monday 8:00 — the week ahead.' },
  { key: 'celebrations', label: 'Birthdays and thanks', hint: 'Names only — no dates or contact details.' },
];

export const GROUP_LANGS = [
  { value: 'en', label: 'English' },
  { value: 'uz', label: 'O‘zbekcha' },
  { value: 'ru', label: 'Русский' },
];

export const postOn = (group, key) => !(group && group.posts && group.posts[key] === false);
