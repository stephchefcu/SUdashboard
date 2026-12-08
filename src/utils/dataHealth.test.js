import { describe, it, expect } from 'vitest';
import { dataHealth } from './dataHealth';

const departments = [{ id: 'd1', name: 'Events' }, { id: 'd2', name: 'Marketing' }];
const m = (id, extra = {}) => ({ id, uid: id, name: `Name ${id}`, email: `${id}@x.com`, department: 'Events', reportsTo: 'boss', telegramChatId: '1', status: 'active', ...extra });
const boss = m('boss', { isAdmin: true, reportsTo: null });
const group = (r, id) => r.groups.find((g) => g.id === id);

describe('dataHealth', () => {
  it('a tidy team has nothing to fix', () => {
    const r = dataHealth({ members: [boss, m('a'), m('b')], departments, projects: [{ id: 'p', title: 'P', assignedMembers: ['a', 'b@x.com'], createdBy: 'boss' }] });
    expect(r.toFix).toBe(0);
    expect(r.groups).toEqual([]);
  });

  it('flags missing and stale departments, but not archived members', () => {
    const r = dataHealth({ members: [boss, m('a', { department: '' }), m('b', { department: 'Old Dept' }), m('c', { department: '', status: 'archived' })], departments });
    expect(group(r, 'department').items.map((i) => [i.member.id, i.detail])).toEqual([
      ['a', 'No department set'], ['b', '“Old Dept” isn’t a department any more'],
    ]);
    expect(r.toFix).toBe(2);
  });

  it('flags a manager who left or no longer exists', () => {
    const r = dataHealth({ members: [boss, m('gone', { status: 'archived' }), m('a', { reportsTo: 'gone' }), m('b', { reportsTo: 'ghost' })], departments });
    expect(group(r, 'manager').items.map((i) => i.member.id)).toEqual(['a', 'b']);
    expect(group(r, 'manager').items[0].detail).toMatch(/former member/);
  });

  it('turns names, emails-where-not-allowed and old ids into account ids', () => {
    const legacy = m('legacy-doc', { uid: 'u9', name: 'Lola' });
    const r = dataHealth({
      members: [boss, m('a', { name: 'Ali' }), legacy], departments,
      projects: [{ id: 'p1', title: 'Fair', assignedMembers: ['Ali', 'legacy-doc', 'boss'], createdBy: 'boss' }],
      events: [{ id: 'e1', title: 'Gala', organizer: 'a@x.com', assignedMembers: [] }],
    });
    const items = group(r, 'references').items;
    expect(items[0]).toMatchObject({ title: 'Fair', fix: { col: 'projects', patch: { assignedMembers: ['a', 'u9', 'boss'] } } });
    expect(items[0].detail).toBe('Ali is listed by name · Lola is listed by an old id');
    expect(items[1]).toMatchObject({ title: 'Gala', fix: { col: 'events', patch: { organizer: 'a' } } });
  });

  it('does not offer a fix for an unknown or ambiguous person, and skips archived items', () => {
    const r = dataHealth({
      members: [boss, m('a', { name: 'Ali' }), m('b', { name: 'Ali' })], departments,
      projects: [
        { id: 'p1', title: 'One', assignedMembers: ['Ali'] },
        { id: 'p2', title: 'Two', assignedMembers: ['Nobody'] },
        { id: 'p3', title: 'Old', status: 'archived', assignedMembers: ['Nobody'] },
      ],
    });
    const items = group(r, 'references').items;
    expect(items.map((i) => [i.title, i.fix])).toEqual([['One', undefined], ['Two', undefined]]);
    expect(items[0].detail).toMatch(/could be 2 people/);
    expect(items[1].detail).toMatch(/isn’t anyone on the team/);
  });

  it('flags proposals routed to a former member', () => {
    const r = dataHealth({
      members: [boss, m('gone', { status: 'archived' }), m('a')], departments,
      projects: [{ id: 'p1', title: 'Podcast', status: 'proposed', proposedTo: 'gone', proposedBy: 'a', createdBy: 'a' }, { id: 'p2', title: 'Fine', status: 'proposed', proposedTo: 'boss', proposedBy: 'a', createdBy: 'a' }],
    });
    expect(group(r, 'stuck').items.map((i) => i.title)).toEqual(['Podcast']);
  });

  it('checks open meetings too: attendees by name, organiser by email', () => {
    const r = dataHealth({
      members: [boss, m('a', { name: 'Ali' }), m('b')], departments,
      meetings: [
        { id: 'm1', title: 'Sync', status: 'upcoming', organizer: 'b@x.com', attendees: ['Ali', 'b', 'a@x.com'] },
        { id: 'm2', title: 'Done', status: 'completed', organizer: 'b@x.com', attendees: ['Ali'] },
      ],
    });
    const items = group(r, 'references').items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ title: 'Sync', to: '/app/meetings?open=m1', fix: { col: 'meetings', patch: { organizer: 'b', attendees: ['a', 'b', 'a@x.com'] } } });
  });

  it('a proposer by name is flagged; a stuck meeting proposal too', () => {
    const r = dataHealth({
      members: [boss, m('gone', { status: 'archived' }), m('a', { name: 'Ali' })], departments,
      events: [{ id: 'e1', title: 'Gala', status: 'upcoming', proposedBy: 'Ali', assignedMembers: [] }],
      meetings: [{ id: 'm1', title: 'Ask', status: 'proposed', proposedBy: 'a', proposedTo: 'gone', organizer: 'a', attendees: [] }],
    });
    expect(group(r, 'references').items[0]).toMatchObject({ fix: { col: 'events', patch: { proposedBy: 'a' } } });
    expect(group(r, 'stuck').items.map((i) => i.to)).toEqual(['/app/meetings?open=m1']);
  });

  it('flags two active records with one email', () => {
    const r = dataHealth({ members: [boss, m('a'), m('a2', { email: 'A@x.com' })], departments });
    expect(group(r, 'duplicates').items.map((i) => i.member.id)).toEqual(['a', 'a2']);
  });

  it('no manager and no Telegram are informational only', () => {
    const r = dataHealth({ members: [boss, m('a', { reportsTo: null, telegramChatId: null })], departments });
    expect(group(r, 'noManager').items.map((i) => i.member.id)).toEqual(['a']); // not the admin
    expect(group(r, 'telegram').items.map((i) => i.member.id)).toEqual(['a']);
    expect(r.toFix).toBe(0);
  });
});
