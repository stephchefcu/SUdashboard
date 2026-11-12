import { describe, it, expect } from 'vitest';
import { departmentStaffing, recentActivity } from './teamStats';

describe('departmentStaffing', () => {
  it('counts active members per department, keeping empty configured ones', () => {
    const out = departmentStaffing(
      [{ name: 'Tech' }, { name: 'Events' }],
      [{ department: 'Tech' }, { department: 'Tech' }, { department: 'Media' }, { department: 'Tech', status: 'archived' }],
    );
    expect(out).toEqual([{ name: 'Tech', count: 2 }, { name: 'Media', count: 1 }, { name: 'Events', count: 0 }]);
  });
});

describe('recentActivity', () => {
  it('leaves out archived members and unapproved or denied items, newest first', () => {
    const out = recentActivity({
      members: [{ id: 'a', name: 'Ann', joinDate: '2026-11-01' }, { id: 'x', name: 'Xavier', joinDate: '2026-11-10', status: 'archived' }],
      projects: [{ title: 'Live', createdAt: '2026-11-05', status: 'todo' }, { title: 'Pending', createdAt: '2026-11-09', status: 'proposed' }],
      events: [{ title: 'Nope', date: '2026-11-08', status: 'denied' }],
      announcements: [{ title: 'Hi', date: '2026-11-03', author: 'x' }],
    });
    expect(out.map((x) => x.description)).toEqual(['“Live”', '“Hi”', 'Ann joined the team.']);
  });
  it('respects the limit', () => {
    const members = Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, joinDate: `2026-01-${String(i + 1).padStart(2, '0')}` }));
    expect(recentActivity({ members }, 5)).toHaveLength(5);
  });
});
