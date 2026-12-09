import { describe, it, expect } from 'vitest';
import { progressFromTasks, withDoneAt } from './projectProgress';

describe('progressFromTasks', () => {
  it('is the share of tasks done', () => {
    expect(progressFromTasks([{ status: 'done' }, { status: 'todo' }, { status: 'in-progress' }])).toBe(33);
    expect(progressFromTasks([{ status: 'done' }])).toBe(100);
  });
  it('is null with no tasks, so a stored value stands', () => {
    expect(progressFromTasks([])).toBe(null);
    expect(progressFromTasks(undefined)).toBe(null);
  });
});

describe('withDoneAt', () => {
  const now = '2026-12-11T10:00:00.000Z';
  it('stamps the moment a task becomes done', () => {
    expect(withDoneAt({ status: 'todo' }, { status: 'done' }, now).doneAt).toBe(now);
    expect(withDoneAt(null, { status: 'done' }, now).doneAt).toBe(now);
  });
  it('keeps the first stamp while it stays done', () => {
    expect(withDoneAt({ status: 'done', doneAt: 'a' }, { status: 'done', doneAt: 'a', title: 'x' }, now).doneAt).toBe('a');
    expect(withDoneAt({ status: 'done', doneAt: 'a' }, { status: 'done' }, now).doneAt).toBe('a');
  });
  it('clears it when the task is re-opened', () => {
    const r = withDoneAt({ status: 'done', doneAt: 'a' }, { status: 'todo', doneAt: 'a' }, now);
    expect('doneAt' in r && r.doneAt === undefined).toBe(true);
    expect(withDoneAt({ status: 'todo' }, { status: 'in-progress' }, now)).toEqual({ status: 'in-progress' });
  });
});
