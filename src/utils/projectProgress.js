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

/**
 * `next` with `doneAt` kept in step with its status: stamped the moment a task
 * becomes done, cleared (undefined = deleted by the save) when it's re-opened.
 * Department groups' "Friday wins" counts tasks done this week by it.
 */
export function withDoneAt(prev, next, nowIso = new Date().toISOString()) {
  const wasDone = prev?.status === 'done';
  const isDone = next?.status === 'done';
  if (isDone && !wasDone) return { ...next, doneAt: nowIso };
  if (isDone) return next.doneAt || !prev?.doneAt ? next : { ...next, doneAt: prev.doneAt };
  return next.doneAt || prev?.doneAt ? { ...next, doneAt: undefined } : next;
}
