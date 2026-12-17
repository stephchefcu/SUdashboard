// The project's task board: how much of the Done column to show, and a task's
// checklist (small steps inside one task). Pure, unit-tested in taskBoard.test.js.
//
// Done column: the newest DONE_SHOWN finished tasks, the rest behind "Show N
// older" — it used to list every task ever finished at full size, so on a busy
// project it was the longest column and the loudest thing on the page.
//
// Checklist: `task.checklist = [{ id, text, done }]`. Steps have no owner, date
// or reminders of their own, and they don't move the project's progress — that
// stays whole tasks (progressFromTasks), so a task with ten steps counts as one.

export const DONE_SHOWN = 5;
export const MAX_STEPS = 30;
export const MAX_STEP_CHARS = 200;

const time = (v) => {
  const n = Date.parse(v || '');
  return Number.isFinite(n) ? n : 0;
};

/** Newest finished first: by doneAt, then createdAt (older tasks have no doneAt). */
export function sortDone(tasks = []) {
  return [...tasks].sort((a, b) =>
    (time(b?.doneAt) - time(a?.doneAt)) || (time(b?.createdAt) - time(a?.createdAt)) || ((b?.order || 0) - (a?.order || 0)));
}

/**
 * Split the Done column into what's shown and what's behind "Show N older".
 * `keepId` (a ?task= link) is always shown, even when it's older.
 */
export function splitDone(tasks = [], { showAll = false, keepId = null, limit = DONE_SHOWN } = {}) {
  const sorted = sortDone(tasks.filter(Boolean));
  if (showAll || sorted.length <= limit) return { shown: sorted, hidden: [] };
  const shown = sorted.slice(0, limit);
  const hidden = sorted.slice(limit);
  const kept = keepId == null ? -1 : hidden.findIndex((t) => String(t.id) === String(keepId));
  if (kept >= 0) shown.push(...hidden.splice(kept, 1));
  return { shown, hidden };
}

/** A new step id; `rand` is injectable for tests. */
export function stepId(rand = Math.random) {
  return `s-${Date.now().toString(36)}${Math.floor(rand() * 1e6).toString(36)}`;
}

/** The checklist as stored: trimmed text, no empty steps, bounded. Missing = []. */
export function cleanChecklist(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const s of list) {
    const text = String(s?.text || '').trim().slice(0, MAX_STEP_CHARS);
    if (!text) continue;
    let id = String(s?.id || '') || stepId();
    while (seen.has(id)) id = stepId();
    seen.add(id);
    out.push({ id, text, done: s?.done === true });
    if (out.length >= MAX_STEPS) break;
  }
  return out;
}

/** { done, total } — total 0 when the task has no steps. */
export function checklistProgress(list) {
  const steps = Array.isArray(list) ? list.filter((s) => s && String(s.text || '').trim()) : [];
  return { done: steps.filter((s) => s.done === true).length, total: steps.length };
}

/** The checklist with one step ticked or unticked. */
export function toggleStep(list, id) {
  return (Array.isArray(list) ? list : []).map((s) => (String(s?.id) === String(id) ? { ...s, done: !s.done } : s));
}
