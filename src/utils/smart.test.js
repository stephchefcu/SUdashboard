import { describe, it, expect } from 'vitest';
import { cleanNumber, smartCheck, smartScore, targetText, resultOf, needsResult, smartFields, aimsList, aimOf, newAimId, goalStats } from './smart';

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

describe('term aims', () => {
  const aims = [{ id: 'aim-1', name: 'More first-years at events' }, { id: 'aim-2', name: 'Better welfare' }];
  it('reads the list from settings, ignoring junk', () => {
    expect(aimsList({ aims: { list: [...aims, { id: 'x', name: ' ' }, null, { name: 'no id' }] } })).toEqual(aims);
    expect(aimsList({})).toEqual([]);
  });
  it('a project serves an aim by id; a removed aim reads as none', () => {
    expect(aimOf({ aimId: 'aim-2' }, aims).name).toBe('Better welfare');
    expect(aimOf({ aimId: 'gone' }, aims)).toBeNull();
  });
  it('R is lit by an aim or by "why", and the hint offers aims when there are some', () => {
    const p = { ...full, why: undefined };
    expect(smartCheck(p, aims)[3].ok).toBe(false);
    expect(smartCheck(p, aims)[3].hint).toBe('Pick the term aim it serves, or say why it matters.');
    expect(smartCheck({ ...p, aimId: 'aim-1' }, aims)[3].ok).toBe(true);
    expect(smartCheck({ ...p, aimId: 'gone' }, aims)[3].ok).toBe(false);
    expect(smartScore({ ...p, aimId: 'aim-1' }, aims)).toBe(5);
  });
  it('new ids are unique; the form keeps only a sane id', () => {
    let i = 0;
    const rand = () => [0.1, 0.1, 0.123456][i++];
    const first = newAimId([], () => 0.1);
    expect(newAimId([{ id: first }], rand)).not.toBe(first);
    expect(smartFields({ aimId: 'aim-1' }).aimId).toBe('aim-1');
    expect(smartFields({ aimId: '' }).aimId).toBeUndefined();
    expect(smartFields({ aimId: 'a/b' }).aimId).toBeUndefined();
  });
});

describe('goalStats', () => {
  const aims = [{ id: 'a1', name: 'Freshers' }, { id: 'a2', name: 'Welfare' }];
  const now = Date.parse('2026-12-14T00:00:00Z');
  const projects = [
    { id: 'p1', status: 'done', completedAt: '2026-12-01T00:00:00Z', targetValue: 20, targetUnit: 'stalls', actualValue: 22, aimId: 'a1' },
    { id: 'p2', status: 'done', completedAt: '2026-11-01T00:00:00Z', targetValue: 50, targetUnit: 'people', actualValue: 30, aimId: 'a1' },
    { id: 'p3', status: 'done', completedAt: '2026-11-20T00:00:00Z', targetValue: 10, targetUnit: 'posts' },
    { id: 'p4', status: 'active', aimId: 'a1' },
    { id: 'p5', status: 'proposed', aimId: 'a2' },
    { id: 'p6', status: 'denied', aimId: 'a2' },
    { id: 'old', status: 'done', completedAt: '2025-01-01T00:00:00Z', targetValue: 5, targetUnit: 'x', actualValue: 9 },
    { ...full, id: 'p7', status: 'active' },
  ];
  it('counts hits, missing results, SMART projects and aims — leaving out what is too old', () => {
    const r = goalStats(projects, aims, now - 180 * 864e5);
    expect(r).toMatchObject({ targeted: 3, withResult: 2, hit: 1, total: 5, smart: 1, noAim: 2 });
    expect(r.results.map((x) => x.project.id)).toEqual(['p1', 'p2']);
    expect(r.byAim).toEqual([
      { aim: aims[0], open: 1, finished: 2, hit: 1 },
      { aim: aims[1], open: 0, finished: 0, hit: 0 }, // a proposal isn't work yet
    ]);
  });
  it('with no period, everything counts', () => {
    expect(goalStats(projects, aims).withResult).toBe(3);
  });
});
