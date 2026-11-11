import { describe, it, expect } from 'vitest';
import { memberStats } from './memberStats';

const NOW = Date.parse('2026-11-11T06:00:00Z');
const me = { id: 'u1', joinDate: '2024-11-12' };

describe('memberStats', () => {
  it('counts only held events the member went to or organised', () => {
    const events = [
      { id: 'a', date: '2026-10-01', going: ['u1'] },                       // past, going
      { id: 'b', date: '2026-12-01', going: ['u1'] },                       // upcoming
      { id: 'c', date: '2026-12-01', status: 'archived', going: ['u1'] },   // finished early
      { id: 'd', date: '2026-10-01', status: 'cancelled', going: ['u1'] },
      { id: 'e', date: '2026-10-01', organizer: 'u1' },
      { id: 'f', date: '2026-10-01', going: ['u2'] },
    ];
    expect(memberStats(me, { events }, NOW).eventsAttended).toBe(3);
  });
  it('projects, tasks, meetings, thanks, years', () => {
    const s = memberStats(me, {
      projects: [
        { status: 'done', assignedMembers: ['u1'] },
        { status: 'in-progress', assignedMembers: ['u1'] },
        { status: 'proposed', assignedMembers: ['u1'] },
        { status: 'done', assignedMembers: ['u2'] },
      ],
      tasks: [{ assignedTo: 'u1', status: 'done' }, { assignedTo: 'u1', status: 'todo' }],
      meetings: [{ status: 'completed', attendees: ['u1'] }, { status: 'upcoming', attendees: ['u1'] }],
      kudos: [{ to: 'u1' }, { to: 'u1' }, { to: 'u2' }],
    }, NOW);
    expect(s).toMatchObject({ projects: 2, projectsFinished: 1, tasksDone: 1, meetings: 1, thanks: 2, yearsInSu: 1 });
  });
  it('anniversary day counts the new year; no joinDate → null', () => {
    expect(memberStats({ id: 'x', joinDate: '2024-11-11' }, {}, NOW).yearsInSu).toBe(2);
    expect(memberStats({ id: 'x' }, {}, NOW).yearsInSu).toBeNull();
    expect(memberStats(null)).toBeNull();
  });
});
