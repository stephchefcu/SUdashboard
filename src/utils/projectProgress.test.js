import { describe, it, expect } from 'vitest';
import { progressFromTasks } from './projectProgress';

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
