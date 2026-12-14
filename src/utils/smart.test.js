import { describe, it, expect } from 'vitest';
import { cleanNumber, smartCheck, smartScore, targetText, resultOf, needsResult, smartFields } from './smart';

const full = { goal: 'A fair with 20 stalls', targetValue: 20, targetUnit: 'stalls', assignedMembers: ['a'], why: 'Societies need members', startDate: '2026-01-05', dueDate: '2026-02-01' };

describe('SMART check', () => {
  it('all five when everything is there', () => {
    expect(smartCheck(full).map((x) => x.ok)).toEqual([true, true, true, true, true]);
    expect(smartScore(full)).toBe(5);
  });
  it('says what is missing, and never needs it', () => {
    const c = smartCheck({ title: 'Just a title' });
    expect(c.map((x) => x.ok)).toEqual([false, false, false, false, false]);
    expect(c.find((x) => x.key === 'T').hint).toBe('Set a due date.');
  });
  it('a target needs a number above 0 and a unit; dates must be in order', () => {
    expect(smartCheck({ ...full, targetValue: 0 })[1].ok).toBe(false);
    expect(smartCheck({ ...full, targetUnit: ' ' })[1].ok).toBe(false);
    const late = smartCheck({ ...full, startDate: '2026-03-01' })[4];
    expect(late).toMatchObject({ ok: false, hint: 'The start is after the due date.' });
  });
});

describe('targets and results', () => {
  it('reads numbers people type', () => {
    expect(cleanNumber('1 500')).toBe(1500);
    expect(cleanNumber('2,5')).toBe(2.5);
    expect(cleanNumber('abc')).toBe(null);
    expect(cleanNumber(-1)).toBe(null);
    expect(cleanNumber('')).toBe(null);
  });
  it('describes the target and the result', () => {
    expect(targetText({ targetValue: 1500, targetUnit: 'attendees' })).toBe('1,500 attendees');
    expect(targetText({ targetUnit: 'x' })).toBe('');
    expect(resultOf({ targetValue: 150, actualValue: 162, targetUnit: 'attendees' })).toMatchObject({ hit: true, text: '162 of 150 attendees · 108%' });
    expect(resultOf({ targetValue: 150, actualValue: 162 }).text).toBe('162 of 150 · 108%');
    expect(resultOf({ targetValue: 150, actualValue: 90 }).hit).toBe(false);
    expect(resultOf({ targetValue: 150 })).toBe(null);
  });
  it('asks for a result only for a recently finished project with a target and none yet', () => {
    const now = Date.parse('2026-02-10T10:00:00Z');
    const done = { ...full, status: 'done', completedAt: '2026-02-05T10:00:00Z' };
    expect(needsResult(done, now)).toBe(true);
    expect(needsResult({ ...done, actualValue: 18 }, now)).toBe(false);
    expect(needsResult({ ...done, actualValue: 0 }, now)).toBe(false); // 0 is a result
    expect(needsResult({ ...done, status: 'in-progress' }, now)).toBe(false);
    expect(needsResult({ ...done, targetValue: undefined }, now)).toBe(false);
    expect(needsResult({ ...done, completedAt: '2025-11-01T10:00:00Z' }, now)).toBe(false);
    expect(needsResult({ ...done, completedAt: undefined, dueDate: '2026-02-01' }, now)).toBe(true);
  });
  it('turns form values into fields; blanks are removed', () => {
    expect(smartFields({ goal: ' Fair ', targetValue: '20', targetUnit: 'stalls', why: '', startDate: 'nope', actualValue: '' }))
      .toEqual({ goal: 'Fair', targetValue: 20, targetUnit: 'stalls', actualValue: undefined, why: undefined, startDate: undefined });
  });
});
