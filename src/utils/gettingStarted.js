// The getting-started checklist on the dashboard: four first steps for a new
// member. Each is "done" from real data, so it ticks itself off. Pure.

/** [{ key, label, hint, done }] for `member`. */
export function gettingStartedSteps(member, { projects = [], kudos = [] } = {}) {
  const id = member?.id;
  const onProject = projects.some((p) => p && !['proposed', 'denied'].includes(String(p.status || '').toLowerCase())
    && ((Array.isArray(p.assignedMembers) && p.assignedMembers.includes(id)) || p.createdBy === id));
  return [
    { key: 'profile', label: 'Add a photo and your birthday', hint: 'So teammates recognise you — and wish you a happy birthday.', done: !!(member?.avatar && member?.birthDate) },
    { key: 'telegram', label: 'Connect Telegram', hint: 'Reminders, event invites and chat messages, right in Telegram.', done: !!member?.telegramChatId },
    { key: 'project', label: 'Join a project', hint: 'Find one that needs a hand in Projects → All.', done: onProject },
    { key: 'thanks', label: 'Say thanks to someone', hint: 'Open a teammate’s profile and tap “Say thanks”.', done: kudos.some((k) => k && k.from === id) },
  ];
}
