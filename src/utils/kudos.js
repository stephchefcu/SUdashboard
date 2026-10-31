// Kudos: a "🙏 Thank" from one member to another, for a finished project, a
// done task, an event, or just in general. Stored in kudos/{id}, where the id
// is built from who / whom / what, so the same thanks can only exist once
// (firestore.rules pins the id to exactly this shape). Pure helpers.

export const KUDOS_KINDS = ['projects', 'tasks', 'events', 'general'];
export const MAX_KUDOS_MESSAGE = 280;

/** "Today" in Tashkent as YYYYMMDD — general thanks are once a day per person. */
export const tashkentDayKey = (ms = Date.now()) =>
  new Date(ms + 5 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');

/**
 * The kudos doc id for this thanks. itemId: the project / event id, a
 * "projectId.taskId" for a task, or the Tashkent day key for general thanks.
 */
export const kudosId = (from, to, kind, itemId) => `${from}_${to}_${kind}_${itemId}`;

/** Item id for a task's kudos. */
export const taskItemId = (projectId, taskId) => `${projectId}.${taskId}`;

/** Can `user` thank `member`? Not yourself, not an archived member, not nobody. */
export const canThank = (user, member) =>
  !!user?.id && !!member?.id && user.id !== member.id && (member.status || '') !== 'archived';

/** "for Autumn Fair" / "" — the phrase shown after "thanked you". */
export const kudosFor = (k) => (k?.itemTitle ? `for ${k.itemTitle}` : '');

/** Kudos received by `uid`, newest first (createdAt in ms). */
export const receivedBy = (all = [], uid) =>
  all.filter((k) => k && k.to === uid)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
