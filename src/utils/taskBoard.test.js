import { describe, it, expect } from 'vitest';
import { splitDone, sortDone, cleanChecklist, checklistProgress, toggleStep, DONE_SHOWN, MAX_STEPS } from './taskBoard';

const task = (id, doneAt, createdAt = '2026-01-01T00:00:00Z') => ({ id, status: 'done', doneAt, createdAt });

describe('done column', () => {
  it('sorts newest finished first, tasks without doneAt last', () => {
    const list = [task('old', undefined), task('a', '2026-12-01T10:00:00Z'), task('b', '2026-12-10T10:00:00Z')];
    expect(sortDone(list).map((t) => t.id)).toEqual(['b', 'a', 'old']);
  });

  it('shows everything when there are few', () => {
    const list = [task('a', '2026-12-01'), task('b', '2026-12-02')];
    expect(splitDone(list)).toEqual({ shown: sortDone(list), hidden: [] });
  });

  it('keeps the newest few and hides the rest', () => {
    const list = Array.from({ length: 8 }, (_, i) => task(`t${i}`, `2026-12-0${i + 1}`));
    const { shown, hidden } = splitDone(list);
    expect(shown).toHaveLength(DONE_SHOWN);
    expect(shown[0].id).toBe('t7');
    expect(hidden.map((t) => t.id)).toEqual(['t2', 't1', 't0']);
    expect(splitDone(list, { showAll: true }).hidden).toEqual([]);
  });

  it('always shows a linked task, even an old one', () => {
    const list = Array.from({ length: 8 }, (_, i) => task(`t${i}`, `2026-12-0${i + 1}`));
    const { shown, hidden } = splitDone(list, { keepId: 't0' });
    expect(shown.map((t) => t.id)).toContain('t0');
    expect(hidden.map((t) => t.id)).toEqual(['t2', 't1']);
  });
});

describe('checklist', () => {
  it('cleans what is stored', () => {
    expect(cleanChecklist(undefined)).toEqual([]);
    const out = cleanChecklist([{ id: 'a', text: '  Get quotes ', done: true }, { id: 'b', text: '   ' }, { id: 'a', text: 'Pay', done: 'yes' }]);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual({ id: 'a', text: 'Get quotes', done: true });
    expect(out[1].id).not.toBe('a');
    expect(out[1].done).toBe(false);
    expect(cleanChecklist(Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, text: 'x' })))).toHaveLength(MAX_STEPS);
  });

  it('counts and toggles', () => {
    const list = [{ id: 'a', text: 'One', done: true }, { id: 'b', text: 'Two', done: false }];
    expect(checklistProgress(list)).toEqual({ done: 1, total: 2 });
    expect(checklistProgress(null)).toEqual({ done: 0, total: 0 });
    expect(checklistProgress(toggleStep(list, 'b'))).toEqual({ done: 2, total: 2 });
    expect(toggleStep(list, 'a')[0].done).toBe(false);
  });
});
