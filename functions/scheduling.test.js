// Unit tests for functions/scheduling.js. Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { isLiveItem, isPastLiveEvent, missingStatusFill, progressToHeal } = require('./scheduling.js');
const { progressFromTasks } = require('./telegramActions.js');

describe('isLiveItem', () => {
  it('treats upcoming / active work as live', () => {
    for (const status of ['upcoming', 'todo', 'in-progress', 'done', 'published']) {
      expect(isLiveItem({ status })).toBe(true);
    }
  });
  it('treats a legacy item with no status as live', () => {
    expect(isLiveItem({ title: 'Old meeting' })).toBe(true);
  });
  it('excludes proposals and denied / cancelled / archived / completed items', () => {
    for (const status of ['proposed', 'denied', 'cancelled', 'archived', 'completed', 'Cancelled']) {
      expect(isLiveItem({ status })).toBe(false);
    }
  });
  it('tolerates junk input', () => {
    expect(isLiveItem(null)).toBe(true);
    expect(isLiveItem(undefined)).toBe(true);
  });
});

describe('isPastLiveEvent', () => {
  const today = '2026-11-12';
  it('finishes an upcoming event once its date has passed', () => {
    expect(isPastLiveEvent({ date: '2026-11-11', status: 'upcoming' }, today)).toBe(true);
    expect(isPastLiveEvent({ date: '2025-01-01' }, today)).toBe(true); // legacy: no status
  });
  it('leaves today and future events alone', () => {
    expect(isPastLiveEvent({ date: today, status: 'upcoming' }, today)).toBe(false);
    expect(isPastLiveEvent({ date: '2026-11-13', status: 'upcoming' }, today)).toBe(false);
  });
  it('leaves proposals, denied and finished events alone', () => {
    for (const status of ['proposed', 'denied', 'archived', 'cancelled', 'completed']) {
      expect(isPastLiveEvent({ date: '2026-01-01', status }, today)).toBe(false);
    }
  });
  it('leaves events without a date alone', () => {
    expect(isPastLiveEvent({ status: 'upcoming' }, today)).toBe(false);
    expect(isPastLiveEvent(null, today)).toBe(false);
  });
});

describe('missingStatusFill', () => {
  it('gives legacy projects and events the status everything already reads them as', () => {
    expect(missingStatusFill('projects', { title: 'x' })).toBe('todo');
    expect(missingStatusFill('events', { title: 'x', status: '' })).toBe('upcoming');
  });
  it('leaves anything with a status, and other collections, alone', () => {
    expect(missingStatusFill('projects', { status: 'archived' })).toBeNull();
    expect(missingStatusFill('meetings', {})).toBeNull();
    expect(missingStatusFill('events', null)).toBeNull();
  });
});

describe('progressToHeal', () => {
  const tasks = [{ status: 'done' }, { status: 'todo' }];
  it('brings an open project in line with its tasks', () => {
    expect(progressToHeal({ status: 'in-progress', progress: 40 }, tasks, progressFromTasks)).toBe(50);
    expect(progressToHeal({ status: 'todo', progress: 40 }, [{ status: 'todo' }], progressFromTasks)).toBe(0);
  });
  it('leaves it alone when it already matches, has no tasks, is manual or not open', () => {
    expect(progressToHeal({ status: 'in-progress', progress: 50 }, tasks, progressFromTasks)).toBeNull();
    expect(progressToHeal({ status: 'in-progress', progress: 40 }, [], progressFromTasks)).toBeNull();
    expect(progressToHeal({ status: 'in-progress', progress: 40, progressManual: true }, tasks, progressFromTasks)).toBeNull();
    expect(progressToHeal({ status: 'done', progress: 100 }, tasks, progressFromTasks)).toBeNull();
  });
});
