import { describe, it, expect } from 'vitest';
import { needsYou, dueLabel } from './needsYou';

const NOW = Date.parse('2026-11-11T06:00:00Z'); // Wed 11 Nov, Tashkent
const me = { id: 'me', isAdmin: false };

describe('needsYou', () => {
  it('nothing for a signed-out user', () => expect(needsYou({})).toEqual([]));

  it('tasks and action items due soon or overdue, most urgent first', () => {
    const list = needsYou({
      user: me, now: NOW,
      projects: [{ id: 'p', title: 'Fair', status: 'in-progress' }, { id: 'old', status: 'done' }],
      tasks: [
        { id: 't1', projectId: 'p', title: 'Posters', dueDate: '2026-11-13' },
        { id: 't2', projectId: 'p', title: 'Late', dueDate: '2026-11-09' },
        { id: 't3', projectId: 'p', title: 'Far', dueDate: '2026-11-30' },
        { id: 't4', projectId: 'p', title: 'Done', dueDate: '2026-11-11', status: 'done' },
        { id: 't5', projectId: 'old', title: 'Closed project', dueDate: '2026-11-11' },
        { id: 't6', projectId: 'p', title: 'No date' },
        { id: 't7', projectId: 'gone', title: 'Project not loaded (long finished)', dueDate: '2026-11-11' },
      ],
      actions: [{ id: 'a1', text: 'Book room', dueDate: '2026-11-11', meetingTitle: 'Sync' }, { id: 'a2', text: 'Sent', dueDate: '2026-11-11', taskId: 'x' }],
    });
    expect(list.map((i) => [i.title, i.detail])).toEqual([
      ['Late', 'Overdue · Fair'],
      ['Book room', 'Due today · from “Sync”'],
      ['Posters', 'Due Fri 13 Nov · Fair'],
    ]);
  });

  it('approvals routed to me (admins: all); never my own', () => {
    const items = {
      projects: [{ id: 'p1', title: 'Prop', status: 'proposed', proposedTo: 'me', proposedBy: 'x' }, { id: 'p2', status: 'proposed', proposedTo: 'other' }],
      events: [{ id: 'e1', title: 'Mine', status: 'proposed', proposedTo: 'me', proposedBy: 'me' }],
    };
    expect(needsYou({ user: me, now: NOW, ...items }).map((i) => i.key)).toEqual(['approve-projects-p1']);
    expect(needsYou({ user: { id: 'boss', isAdmin: true }, now: NOW, ...items }).map((i) => i.key).sort())
      .toEqual(['approve-events-e1', 'approve-projects-p1', 'approve-projects-p2']);
  });

  it('unread chats, events this week I am not going to, applications for admins', () => {
    const list = needsYou({
      user: { id: 'me', isAdmin: true }, now: NOW,
      projects: [{ id: 'p', title: 'Fair', status: 'todo' }],
      events: [
        { id: 'e1', title: 'Gala', date: '2026-11-12' },
        { id: 'e2', title: 'Going', date: '2026-11-12', going: ['me'] },
        { id: 'e3', title: 'Far', date: '2026-12-12' },
        { id: 'e4', title: 'Off', date: '2026-11-12', status: 'cancelled' },
      ],
      unreadChats: { projects_p: true, events_gone: true },
      applications: [{ status: 'pending' }, { status: 'approved' }],
    });
    expect(list.map((i) => [i.kind, i.title, i.to])).toEqual([
      ['chat', 'Fair', '/app/projects/p?tab=chat'],
      ['applications', '1 new application', '/app/applications'],
      ['event', 'Gala', '/app/events?open=e1'],
    ]);
  });

  it('dueLabel', () => {
    expect(dueLabel('2026-11-12', '2026-11-11')).toBe('Due tomorrow');
    expect(dueLabel('', '2026-11-11')).toBe('');
  });
});

describe('needsYou — data health', () => {
  const admin = { id: 'boss', isAdmin: true };
  it('admins get one row, last, linking to the Team page card', () => {
    const items = needsYou({ user: admin, dataToFix: 3, applications: [{ status: 'pending' }] });
    expect(items.at(-1)).toMatchObject({ key: 'data-health', title: '3 things to tidy in the team’s records', to: '/app/team?health=1' });
  });
  it('members never see it, and nothing to fix means no row', () => {
    expect(needsYou({ user: { id: 'b' }, dataToFix: 3 })).toEqual([]);
    expect(needsYou({ user: admin, dataToFix: 0 })).toEqual([]);
  });
});

describe('requests', () => {
  it('pending requests sent to me, named, answered from the row', () => {
    const requests = [
      { id: 'r1', kind: 'meeting', from: 'ali', to: 'me', title: 'Budget chat', status: 'pending' },
      { id: 'r2', kind: 'project', from: 'ali', to: 'me', title: 'Done already', status: 'accepted' },
      { id: 'r3', kind: 'project', from: 'me', to: 'ali', title: 'Mine', status: 'pending' },
    ];
    const items = needsYou({ user: { id: 'me' }, now: NOW, requests, nameOf: (id) => (id === 'ali' ? 'Ali Karimov' : '') });
    expect(items).toEqual([expect.objectContaining({
      key: 'request-r1', kind: 'request', action: 'answer', title: 'Budget chat', detail: 'Meeting request from Ali Karimov', to: '/app?request=r1',
    })]);
  });
});

describe('needsYou — Telegram stopped working', () => {
  it('asks a member whose Telegram was lost to connect again, until they do', () => {
    const lost = needsYou({ user: { id: 'c', telegramLostAt: '2026-12-12T10:00:00Z' } });
    expect(lost).toHaveLength(1);
    expect(lost[0]).toMatchObject({ key: 'telegram-lost', kind: 'telegram', action: 'open', to: '/app/profile' });
    expect(needsYou({ user: { id: 'c', telegramLostAt: '2026-12-12T10:00:00Z', telegramChatId: '3' } })).toEqual([]);
    expect(needsYou({ user: { id: 'c' } })).toEqual([]);
  });
});

describe('needsYou — SMART results', () => {
  it('asks the project’s people for the result of a project they just finished', () => {
    const done = { id: 'p9', title: 'Fair', status: 'done', completedAt: '2026-11-09T10:00:00Z', targetValue: 20, targetUnit: 'stalls', assignedMembers: ['me'] };
    const rows = needsYou({ user: { id: 'me' }, now: NOW, projects: [done] });
    expect(rows.map((r) => [r.key, r.action, r.detail])).toEqual([['result-p9', 'result', 'Add the result · target 20 stalls']]);
    // Not someone else's, not once it has a result.
    expect(needsYou({ user: { id: 'other' }, now: NOW, projects: [done] })).toEqual([]);
    expect(needsYou({ user: { id: 'me' }, now: NOW, projects: [{ ...done, actualValue: 18 }] })).toEqual([]);
  });
});
