// Unit tests for functions/highlights.mjs (monthly highlights). Run by `npm test`.
import { describe, it, expect } from 'vitest';
import { previousMonth, monthlyHighlights, highlightsText, toMs } from './highlights.mjs';

const NOW = Date.parse('2026-11-01T05:00:00Z'); // 10:00 Tashkent, 1 Nov

describe('previousMonth', () => {
  it('is the Tashkent month before', () => {
    expect(previousMonth(NOW).key).toBe('2026-10');
    expect(previousMonth(Date.parse('2026-01-01T00:00:00Z')).key).toBe('2025-12');
    // 19:30 UTC on 31 Oct is already 1 Nov in Tashkent
    expect(previousMonth(Date.parse('2026-10-31T19:30:00Z')).label).toBe('October 2026');
  });
  it('toMs reads Firestore timestamps, ISO and numbers', () => {
    expect(toMs({ toMillis: () => 5 })).toBe(5);
    expect(toMs({ seconds: 2 })).toBe(2000);
    expect(toMs('2026-10-01T00:00:00Z')).toBe(Date.parse('2026-10-01T00:00:00Z'));
    expect(Number.isNaN(toMs(null))).toBe(true);
  });
});

describe('monthlyHighlights', () => {
  const members = [
    { id: 'a', name: 'Ali', department: 'Media', joinDate: '2026-10-05' },
    { id: 'b', name: 'Bek', department: 'Events', joinDate: '2025-01-01' },
    { id: 'c', name: 'Cia', department: 'Events', joinDate: '2026-10-02' },
    { id: 'g', name: 'Gone', department: 'Media', joinDate: '2026-10-09', status: 'archived' },
  ];
  const data = {
    members,
    projects: [
      { title: 'Fair', status: 'done', completedAt: '2026-10-20T10:00:00Z', assignedMembers: ['a', 'b'] },
      { title: 'Old', status: 'done', completedAt: '2026-09-20T10:00:00Z', assignedMembers: ['a'] },
      { title: 'Open', status: 'in-progress', completedAt: '2026-10-20T10:00:00Z' },
    ],
    events: [
      { title: 'Gala', date: '2026-10-15', going: ['b', 'c'], organizer: 'b' },
      { title: 'Nope', date: '2026-10-16', status: 'cancelled', going: ['a'] },
    ],
    kudos: [
      { to: 'b', createdAt: Date.parse('2026-10-03T08:00:00Z') },
      { to: 'b', createdAt: { toMillis: () => Date.parse('2026-10-04T08:00:00Z') } },
      { to: 'a', createdAt: Date.parse('2026-10-04T08:00:00Z') },
      { to: 'a', createdAt: Date.parse('2026-09-30T20:00:00Z') }, // 1 Oct 01:00 Tashkent → October
      { to: 'g', createdAt: Date.parse('2026-10-04T08:00:00Z') },  // archived: not named
    ],
  };
  const h = monthlyHighlights(data, NOW);
  it('counts last month only, active members only', () => {
    expect(h.month.key).toBe('2026-10');
    expect(h.newMembers.map((m) => m.id)).toEqual(['c', 'a']);
    expect(h.projectsFinished.map((p) => p.title)).toEqual(['Fair']);
    expect(h.eventsHeld.map((e) => e.title)).toEqual(['Gala']);
    expect(h.mostThanked).toEqual({ count: 2, members: [members[0], members[1]] });
    expect(h.empty).toBe(false);
  });
  it('busiest department: projects + events + thanks', () => {
    // Events: Fair (b) + Gala (b, c — once) + 2 thanks to b = 4; Media: Fair (a) + 2 thanks = 3
    expect(h.busiestDepartment).toEqual({ name: 'Events', score: 4 });
  });
  it('an empty month is flagged', () => {
    expect(monthlyHighlights({ members }, Date.parse('2027-06-01T05:00:00Z')).empty).toBe(true);
  });
  it('builds the Telegram post with escaped names', () => {
    const t = highlightsText(monthlyHighlights({ members: [{ id: 'x', name: '<Zed>', joinDate: '2026-10-01' }] }, NOW), 'https://x.app');
    expect(t).toContain('SU highlights — October 2026');
    expect(t).toContain('1 new member: &lt;Zed&gt;');
    expect(t).not.toContain('Most thanked');
    expect(t).toContain('https://x.app/app');
  });
  it('speaks the reader\'s language', () => {
    const h1 = monthlyHighlights({ members: [{ id: 'x', name: 'Zed', joinDate: '2026-10-01' }, { id: 'y', name: 'Yan', joinDate: '2026-10-02' }] }, NOW);
    const ru = highlightsText(h1, 'https://x.app', 'ru');
    expect(ru).toContain('Итоги SU — Октябрь 2026');
    expect(ru).toContain('Новые участники (2): Zed, Yan');
    expect(ru).toContain('Спасибо за отличный месяц!');
    const uz = highlightsText(h1, '', 'uz');
    expect(uz).toContain('SU yutuqlari — Oktabr 2026');
    expect(uz).toContain('2 ta yangi a’zo');
    expect(highlightsText(h1, '', 'xx')).toContain('2 new members');
  });
});
