import { describe, it, expect } from 'vitest';
import { regionNeeds } from './regionNeeds';
import { reportTodos, weeksToReview, reportRules } from './regionHealth';
import { needsYou } from './needsYou';

const THU = Date.parse('2026-12-17T07:00:00Z'); // week of 14 Dec, due Fri 18
const MON = Date.parse('2026-12-14T07:00:00Z');
const dept = { id: 'fa', name: 'Foreign Affairs', headId: 'boss', deputyIds: ['dep'], reports: { startedAt: '2026-11-20T00:00:00Z', dueDay: 5 } };
const rules = reportRules(dept);
const sent = (week, status = 'approved') => ({ week, sent: true, onTime: true, status });
const region = (x) => ({ id: 'r1', name: 'Andijan', headId: 'h', managerId: 'm', reportWeeks: [sent('2026-12-07')], ...x });
const people = { m: { id: 'm' }, gone: { id: 'gone', status: 'archived' }, h: { id: 'h' } };
const needs = (id, regions, now = THU, d = dept) => regionNeeds({ user: { id }, dept: d, regions, memberOf: (x) => people[x] || null, now })
  .map((r) => [r.title, r.detail, r.to]);

describe('reportTodos', () => {
  const keys = (r, opts) => reportTodos(r, { rules, now: THU, ...opts }).map((t) => [t.week, t.key]);
  it('last week and this week unsent; any kept week sent back; nothing older', () => {
    expect(keys(region({ reportWeeks: [] }))).toEqual([['2026-12-07', 'missing'], ['2026-12-14', 'open']]);
    expect(keys(region({ reportWeeks: [sent('2026-11-23', 'changes'), sent('2026-12-07'), sent('2026-12-14', 'sent')] }))).toEqual([['2026-11-23', 'changes']]);
  });
  it('drafts show when the reports themselves are given', () => {
    expect(keys(region(), { reports: [{ week: '2026-12-07', status: 'approved' }, { week: '2026-12-14', status: 'draft' }] })).toEqual([['2026-12-14', 'draft']]);
  });
  it('a new head of region isn\'t asked for a week due before they took over', () => {
    expect(keys(region({ reportWeeks: [], headSince: { headId: 'h', day: '2026-12-15' } }))).toEqual([['2026-12-14', 'open']]);
    expect(keys(region({ reportWeeks: [], headSince: { headId: 'old', day: '2026-11-01' } }))).toEqual([['2026-12-14', 'open']]);
  });
  it('nothing with no head, or while reports are off', () => {
    expect(keys(region({ headId: null }))).toEqual([]);
    expect(reportTodos(region(), { rules: reportRules({}), now: THU })).toEqual([]);
  });
  it('weeksToReview: sent and not yet reviewed', () => {
    expect(weeksToReview(region({ reportWeeks: [sent('2026-12-14', 'sent'), sent('2026-12-07'), { week: '2026-11-30', status: 'missing' }] }))).toEqual(['2026-12-14']);
  });
});

describe('regionNeeds', () => {
  it('the head of region: due soon, overdue, sent back', () => {
    expect(needs('h', [region()])).toEqual([['Send your Andijan report', 'Due tomorrow · Week of 14 Dec', '/app/your-department/r1?report=2026-12-14']]);
    expect(needs('h', [region()], MON)).toEqual([]); // four days away: not yet
    expect(needs('h', [region({ reportWeeks: [] })], MON)[0].slice(0, 2)).toEqual(['Send your Andijan report', 'Overdue · Week of 7 Dec']);
    expect(needs('h', [region({ reportWeeks: [sent('2026-12-07', 'changes'), sent('2026-12-14')] })])[0].slice(0, 2)).toEqual(['Fix your Andijan report', 'Changes asked · Week of 7 Dec']);
  });
  it('reviews go to the manager; to the leads only when there is none', () => {
    const w = { reportWeeks: [sent('2026-12-07'), sent('2026-12-14', 'sent')] };
    expect(needs('m', [region(w)])).toEqual([['Review the Andijan report', 'Waiting for you · Week of 14 Dec', '/app/your-department/r1?report=2026-12-14']]);
    expect(needs('boss', [region(w)])).toEqual([]);
    for (const managerId of [null, 'gone', 'h']) {
      expect(needs('boss', [region({ ...w, managerId })])).toHaveLength(1);
      expect(needs('dep', [region({ ...w, managerId })])).toHaveLength(1);
      expect(needs('h', [region({ ...w, managerId })])).toEqual([]); // never their own
      expect(needs('someone', [region({ ...w, managerId })])).toEqual([]);
    }
    expect(needs('m', [region(w), region({ ...w, id: 'r2', name: 'Navoi' })])).toEqual([['2 weekly reports to review', 'Andijan, Navoi', '/app/your-department?tab=reports']]);
  });
  it('nothing while reports are off; sorted in with the rest', () => {
    expect(needs('h', [region()], THU, { ...dept, reports: null })).toEqual([]);
    const regionRows = regionNeeds({ user: { id: 'h' }, dept, regions: [region({ reportWeeks: [] })], now: THU });
    const list = needsYou({ user: { id: 'h' }, now: THU, regionRows, actions: [{ id: 'a', text: 'Call', dueDate: '2026-12-17' }] });
    expect(list.map((x) => x.key)).toEqual(['region-report-r1-2026-12-07', 'action-a', 'region-report-r1-2026-12-14']);
  });
});
