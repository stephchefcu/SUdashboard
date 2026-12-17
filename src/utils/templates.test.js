import { describe, it, expect } from 'vitest';
import { templateFromProject, tasksFromTemplate, templateSummary } from './templates';

const project = { title: 'Freshers week', description: 'Welcome new students', dueDate: '2026-09-20' };
const tasks = [
  { title: 'Print posters', order: 2, dueDate: '2026-09-13' },
  { title: 'Book the hall', description: 'Main hall', order: 1, dueDate: '2026-09-01' },
  { title: 'Buy snacks', order: 3 },
  { title: '   ', order: 4 },
];

describe('templateFromProject', () => {
  it('keeps board order, titles and descriptions; due dates become "days before"', () => {
    const t = templateFromProject(project, tasks);
    expect(t.name).toBe('Freshers week');
    expect(t.tasks).toEqual([
      { title: 'Book the hall', description: 'Main hall', daysBeforeDue: 19 },
      { title: 'Print posters', description: '', daysBeforeDue: 7 },
      { title: 'Buy snacks', description: '', daysBeforeDue: null },
    ]);
  });
  it('no project due date: no offsets', () => {
    expect(templateFromProject({ title: 'X' }, tasks).tasks.every((t) => t.daysBeforeDue === null)).toBe(true);
  });
});

describe('tasksFromTemplate', () => {
  const template = templateFromProject(project, tasks);
  it('new project with a due date: dates follow it', () => {
    const out = tasksFromTemplate(template, { dueDate: '2027-09-25' }, (i) => `t${i}`, 'NOW');
    expect(out.map((t) => [t.id, t.title, t.status, t.assignedTo, t.order, t.dueDate])).toEqual([
      ['t0', 'Book the hall', 'todo', '', 1, '2027-09-06'],
      ['t1', 'Print posters', 'todo', '', 2, '2027-09-18'],
      ['t2', 'Buy snacks', 'todo', '', 3, undefined],
    ]);
    expect(out[0].createdAt).toBe('NOW');
  });
  it('new project without a due date: no due dates', () => {
    expect(tasksFromTemplate(template, {}, (i) => i).some((t) => 'dueDate' in t)).toBe(false);
  });
  it('summary', () => {
    expect(templateSummary(template)).toBe('3 tasks · due dates follow the project’s due date');
    expect(templateSummary({ tasks: [{ title: 'a', daysBeforeDue: null }] })).toBe('1 task');
  });
});

describe('templates keep a task\'s checklist', () => {
  it('saves the steps unticked and creates them on the new task', () => {
    const tpl = templateFromProject({ title: 'Fair' }, [
      { title: 'Book DJ', order: 1, checklist: [{ id: 'a', text: 'Get quotes', done: true }, { id: 'b', text: 'Pay', done: false }] },
      { title: 'Posters', order: 2 },
    ]);
    expect(tpl.tasks[0].steps).toEqual(['Get quotes', 'Pay']);
    expect(tpl.tasks[1].steps).toBeUndefined();
    const tasks = tasksFromTemplate(tpl, {}, (i) => `t${i}`);
    expect(tasks[0].checklist).toEqual([{ id: 's1', text: 'Get quotes', done: false }, { id: 's2', text: 'Pay', done: false }]);
    expect(tasks[1].checklist).toBeUndefined();
  });
});
