// Project templates: a recurring project ("Freshers week", "Charity fair") saved
// as a reusable task list, so next time it's one click instead of retyping it.
// templates/{id} = { name, description, tasks: [{ title, description,
// daysBeforeDue, steps? }] } — steps = the task's checklist texts, unticked. Due dates are stored RELATIVE to the project's due date
// ("3 days before"), so they fit whatever date the new project has.
// Admins manage templates (firestore.rules). Pure helpers.

import { cleanChecklist } from './taskBoard';

const DAY = 864e5;
const dayNum = (ymd) => Math.round(Date.parse(`${ymd}T00:00:00Z`) / DAY);
const isYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export const MAX_TEMPLATE_TASKS = 100;

/** A template from a project and its tasks (in board order). */
export function templateFromProject(project, tasks = [], name) {
  const due = isYmd(project?.dueDate) ? project.dueDate : null;
  return {
    name: String(name || project?.title || 'Untitled template').trim().slice(0, 120),
    description: String(project?.description || '').trim().slice(0, 2000),
    tasks: [...tasks]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .slice(0, MAX_TEMPLATE_TASKS)
      .map((t) => ({
        title: String(t.title || '').trim().slice(0, 200),
        description: String(t.description || '').trim().slice(0, 2000),
        daysBeforeDue: due && isYmd(t.dueDate) ? dayNum(due) - dayNum(t.dueDate) : null,
        ...(cleanChecklist(t.checklist).length ? { steps: cleanChecklist(t.checklist).map((c) => c.text) } : {}),
      }))
      .filter((t) => t.title),
  };
}

/**
 * The tasks to create for a new project from `template`. Everyone starts in
 * To do and unassigned; a task gets a due date only when the template has an
 * offset AND the project has a due date. `makeId` builds task ids.
 */
export function tasksFromTemplate(template, project, makeId, nowIso = new Date().toISOString()) {
  const due = isYmd(project?.dueDate) ? project.dueDate : null;
  return (template?.tasks || []).slice(0, MAX_TEMPLATE_TASKS).map((t, i) => {
    const task = {
      id: makeId(i),
      title: t.title,
      description: t.description || '',
      status: 'todo',
      assignedTo: '',
      order: i + 1,
      createdAt: nowIso,
    };
    const steps = cleanChecklist((Array.isArray(t.steps) ? t.steps : []).map((text, n) => ({ id: `s${n + 1}`, text, done: false })));
    if (steps.length) task.checklist = steps;
    if (due && Number.isInteger(t.daysBeforeDue)) {
      task.dueDate = new Date((dayNum(due) - t.daysBeforeDue) * DAY).toISOString().slice(0, 10);
    }
    return task;
  });
}

/** "12 tasks · due dates relative to the project's" — a one-line summary. */
export function templateSummary(template) {
  const n = template?.tasks?.length || 0;
  const dated = (template?.tasks || []).some((t) => Number.isInteger(t.daysBeforeDue));
  return `${n} task${n === 1 ? '' : 's'}${dated ? ' · due dates follow the project’s due date' : ''}`;
}
