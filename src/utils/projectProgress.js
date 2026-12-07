/**
 * A project's progress from its tasks: the share that are done, 0–100, or
 * null with no tasks (then the stored value stands). The same formula as the
 * bot's progressFromTasks (functions/telegramActions.js).
 */
export function progressFromTasks(tasks) {
  const list = Array.isArray(tasks) ? tasks.filter(Boolean) : [];
  if (list.length === 0) return null;
  return Math.round((list.filter((t) => t.status === 'done').length / list.length) * 100);
}
