import { describe, it, expect } from 'vitest';
import { termSummary, archivePlan, rolePassPlan } from './handover';

describe('termSummary', () => {
  const members = [
    { id: 'a', name: 'Aziza', joinDate: '2026-09-10' },
    { id: 'b', name: 'Bek', joinDate: '2025-01-01' },
    { id: 'g', name: 'Gone', status: 'archived', joinDate: '2026-09-11' },
  ];
  const s = termSummary({
    members,
    projects: [
      { id: 'p1', status: 'archived', completedAt: '2026-10-01T10:00:00Z' },
      { id: 'p2', status: 'done', completedAt: '2026-01-01T10:00:00Z' }, // before the term
      { id: 'p3', status: 'in-progress' },
    ],
    events: [{ id: 'e1', status: 'archived', date: '2026-10-05' }, { id: 'e2', status: 'cancelled', date: '2026-10-06' }],
    meetings: [{ id: 'm1', status: 'completed', date: '2026-09-20' }, { id: 'm2', status: 'upcoming', date: '2026-09-21' }],
    kudos: [
      { to: 'a', createdAt: Date.parse('2026-10-02') }, { to: 'a', createdAt: Date.parse('2026-10-03') },
      { to: 'b', createdAt: Date.parse('2026-10-03') }, { to: 'g', createdAt: Date.parse('2026-10-03') },
      { to: 'b', createdAt: Date.parse('2025-10-03') },
    ],
    from: '2026-09-01', to: '2026-12-31',
  });
  it('counts what happened in the term', () => {
    expect(s.totals).toEqual({ members: 2, joined: 1, projects: 1, events: 1, meetings: 1, thanks: 4 });
  });
  it('most thanked: active members, by count', () => {
    expect(s.mostThanked.map((x) => [x.member.id, x.count])).toEqual([['a', 2], ['b', 1]]);
  });
});

describe('archivePlan', () => {
  it('archives finished work only', () => {
    const plan = archivePlan({
      today: '2026-12-20',
      projects: [{ id: 'p1', status: 'done' }, { id: 'p2', status: 'in-progress' }, { id: 'p3', status: 'proposed' }],
      events: [{ id: 'e1', status: 'upcoming', date: '2026-12-01' }, { id: 'e2', status: 'upcoming', date: '2027-01-10' }, { id: 'e3', status: 'cancelled', date: '2026-11-01' }],
      meetings: [{ id: 'm1', status: 'upcoming', date: '2026-12-02' }, { id: 'm2', status: 'proposed', date: '2026-12-02' }],
    });
    expect(plan.map((x) => [x.col, x.item.id, x.status])).toEqual([
      ['projects', 'p1', 'archived'], ['events', 'e1', 'archived'], ['meetings', 'm1', 'completed'],
    ]);
  });
});

describe('rolePassPlan', () => {
  const members = [
    { id: 'pres', name: 'Old President', role: 'President', reportsTo: null },
    { id: 'new', name: 'New President', role: 'Member', reportsTo: 'pres' },
    { id: 'vp', name: 'VP', role: 'Vice President', reportsTo: 'pres' },
    { id: 'gone', name: 'Gone', status: 'archived', reportsTo: 'pres' },
  ];
  it('incoming takes the role and place; reports move; outgoing steps down', () => {
    const plan = rolePassPlan(members, members[0], members[1]);
    const byId = Object.fromEntries(plan.map((m) => [m.id, m]));
    expect(byId.new).toMatchObject({ role: 'President', reportsTo: null });
    expect(byId.vp).toMatchObject({ reportsTo: 'new' });
    expect(byId.pres).toMatchObject({ role: 'Member', reportsTo: 'new' });
    expect(byId.gone).toBeUndefined();
  });
  it('options and no-ops', () => {
    const plan = rolePassPlan(members, members[0], members[1], { takePlace: false, newOutgoingRole: '' });
    expect(plan.map((m) => m.id).sort()).toEqual(['new', 'vp']);
    expect(plan.find((m) => m.id === 'new').reportsTo).toBe('pres');
    expect(rolePassPlan(members, members[0], members[0])).toEqual([]);
  });
});
