import { describe, it, expect } from 'vitest';
import { openProjectCounts, loadText } from './workload';

const members = [
  { id: 'a', uid: 'a', email: 'a@x.com', name: 'Aziza' },
  { id: 'b', uid: 'b', email: 'b@x.com', name: 'Bekzod' },
  { id: 'c', name: 'Charos' },
];

describe('openProjectCounts', () => {
  it('counts open projects each person is on, by id, uid, email or a legacy name', () => {
    const projects = [
      { id: 'p1', status: 'active', assignedMembers: ['a', 'b'] },
      { id: 'p2', status: 'planning', assignedMembers: ['a@x.com'] },
      { id: 'p3', status: 'done', assignedMembers: ['a', 'b'] },
      { id: 'p4', status: 'proposed', assignedMembers: ['a'] },
      { id: 'p5', status: 'denied', assignedMembers: ['b'] },
      { id: 'p6', status: 'active', assignedMembers: ['Charos'] },
    ];
    const c = openProjectCounts(projects, members);
    expect(c.get('a')).toBe(2);
    expect(c.get('b')).toBe(1);
    expect(c.get('c')).toBe(1);
  });

  it('leaves out the project being edited, and people on nothing', () => {
    const projects = [{ id: 'p1', status: 'active', assignedMembers: ['a'] }];
    const c = openProjectCounts(projects, members, 'p1');
    expect(c.size).toBe(0);
  });

  it('words it', () => {
    expect(loadText(0)).toBe('');
    expect(loadText(1)).toBe('1 project');
    expect(loadText(4)).toBe('4 projects');
  });
});
