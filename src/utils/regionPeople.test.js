import { describe, it, expect } from 'vitest';
import { headStats, headWeeks, managerStats, managersOf } from './regionPeople';
import { reportRules } from './regionHealth';

const NOW = Date.parse('2026-12-17T07:00:00Z'); // Thursday, week of 14 Dec, due Fri 18
const dept = { id: 'fa', reports: { startedAt: '2026-11-20T00:00:00Z', dueDay: 5 } };
const rules = reportRules(dept);
const wk = (week, x = {}) => ({ week, sent: true, onTime: true, status: 'approved', ...x });
const missing = (week) => ({ week, sent: false, onTime: false, status: 'missing' });
const good = [wk('2026-11-23'), wk('2026-11-30'), wk('2026-12-07')];
const region = (x) => ({ id: 'r1', name: 'Andijan', headId: 'h', managerId: 'm', group: { linkedAt: '2026-11-01' }, headSeen: { headId: 'h', day: '2026-12-16' }, reportWeeks: good, ...x });
const people = { h: { id: 'h' }, h2: { id: 'h2' }, m: { id: 'm', name: 'Mia' }, m2: { id: 'm2', uid: 'u2', name: 'Bek' }, gone: { id: 'gone', status: 'archived' } };
const opts = { dept, rules, now: NOW, memberOf: (id) => people[id] || Object.values(people).find((p) => p.uid === id) || null };

describe('headStats', () => {
  it('doing well: on time, posting', () => {
    expect(headStats(region(), opts)).toMatchObject({ due: 3, onTime: 3, level: 'success', why: [], posting: { value: 'Last post yesterday' } });
  });
  it('an overdue report or a quiet head needs attention', () => {
    expect(headStats(region({ reportWeeks: [...good.slice(0, 2), missing('2026-12-07')] }), opts)).toMatchObject({ level: 'danger', why: ['Report overdue', 'Reports often late'] });
    expect(headStats(region({ headSeen: { headId: 'h', day: '2026-11-20' } }), opts)).toMatchObject({ level: 'danger', why: ['Quiet in the group'] });
  });
  it('behind on the goal is worth an eye; nothing known is too early to say', () => {
    expect(headStats(region({ goals: { '2026-12': 200 }, monthly: [{ month: '2026-12', start: 100, end: 110 }] }), opts)).toMatchObject({ level: 'warning', why: ['Behind on the goal'] });
    expect(headStats(region({ group: null, headSeen: null }), { ...opts, rules: reportRules({}) })).toMatchObject({ level: 'none', due: 0 });
  });
  it('weeks due before they took over belong to the last head', () => {
    const since = (headId, day) => headWeeks(region({ headSince: { headId, day } }), opts).map((w) => w.week);
    expect(since('h', '2026-12-05')).toEqual(['2026-12-07']);
    expect(since('someone-else', '2026-11-01')).toEqual([]);
  });
  it('the reports themselves win over the stored summary', () => {
    const reports = [{ week: '2026-12-07', status: 'sent', firstSentAt: '2026-12-13T07:00:00Z' }];
    expect(headWeeks(region(), { ...opts, reports }).map((w) => [w.week, w.state])).toEqual([
      ['2026-11-16', 'missing'], ['2026-11-23', 'missing'], ['2026-11-30', 'missing'], ['2026-12-07', 'late'],
    ]);
  });
});

describe('managerStats', () => {
  it('reports on time over their regions, colours, regions without a head', () => {
    const s = managerStats(people.m, [region(), region({ id: 'r2', name: 'Navoi', headId: null }), region({ id: 'r3', name: 'Nukus', headId: 'gone' })], { ...opts, colourOf: (r) => ({ key: r.id === 'r1' ? 'G' : 'Y' }) });
    expect(s).toMatchObject({ due: 3, onTime: 3, colours: { G: 1, Y: 2, R: 0 }, level: 'warning', why: ['2 without a head'] });
    expect(s.heads).toHaveLength(1);
  });
  it('a report left waiting: 3 days is slow; not for a region they head themselves', () => {
    const reports = { r1: [{ week: '2026-12-07', status: 'sent', sentAt: '2026-12-11T07:00:00Z', firstSentAt: '2026-12-11T07:00:00Z' }] };
    const s = managerStats(people.m, [region()], { ...opts, reports });
    expect(s.waiting).toHaveLength(1);
    expect(s).toMatchObject({ waitedDays: 6, level: 'danger' });
    expect(managerStats(people.h, [region({ managerId: 'h' })], { ...opts, reports }).waiting).toEqual([]);
  });
  it('managersOf: worst first, by member whichever id is stored; no manager or a former one last', () => {
    const rows = managersOf([
      region(), region({ id: 'r2', managerId: 'm2', headSeen: null, reportWeeks: [missing('2026-12-07')] }), region({ id: 'r3', managerId: 'u2' }),
      region({ id: 'r4', managerId: null }), region({ id: 'r5', managerId: 'gone' }),
    ], opts);
    expect(rows.map((r) => [r.member?.name, r.regions.length])).toEqual([['Bek', 2], ['Mia', 1], [undefined, 2]]);
    expect(rows[0].heads[0].level).toBe('danger');
  });
});
