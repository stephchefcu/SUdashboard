// Unit tests for functions/morningBrief.js. Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { briefFor } = require('./morningBrief.js');

const today = '2026-11-13';
const data = {
  tasks: [
    { id: 't1', title: 'Print posters', assignedTo: 'b', dueDate: '2026-11-12', projectId: 'p1', projectTitle: 'Freshers Fair' },
    { id: 't2', title: 'Book <stalls>', assignedTo: 'b', dueDate: today, projectId: 'p1', projectTitle: 'Freshers Fair' },
    { id: 't3', title: 'Not mine', assignedTo: 'c', dueDate: today, projectId: 'p1' },
  ],
  actions: [{ id: 'a1', text: 'Book the hall', assignee: 'b', dueDate: today, meetingTitle: 'Budget review' }],
  meetings: [{ id: 'm1', title: 'Weekly sync', startTime: '15:00', location: 'Room 204', attendees: ['b'], organizer: 'boss' }],
  events: [{ id: 'e1', title: 'Gala', time: '18:00', going: ['c'], organizer: 'boss' }],
};

describe('briefFor', () => {
  it("lists the member's day, oldest due first, escaped", () => {
    const b = briefFor({ id: 'b', name: 'Bek Tursunov' }, data, today, 'https://s');
    expect(b.text).toContain('Good morning, Bek!');
    expect(b.text).toMatch(/Print posters — overdue · Freshers Fair[\s\S]*Book &lt;stalls&gt; — today/);
    expect(b.text).toContain('Book the hall — today · from Budget review');
    expect(b.text).toContain('15:00 Weekly sync · Room 204');
    expect(b.text).not.toContain('Gala');
    expect(b.text).not.toContain('Not mine');
  });
  it('one Done button per item, then the off switch', () => {
    const rows = briefFor({ id: 'b', name: 'Bek' }, data, today, 'https://s').markup.inline_keyboard;
    expect(rows.map((r) => r[0].callback_data)).toEqual(['d:p1:t1', 'd:p1:t2', 'a:a1', 'q:off']);
    expect(rows[0][0].text).toBe('✔️ Print posters');
  });
  it('on demand (/today) has no off switch', () => {
    const rows = briefFor({ id: 'b', name: 'Bek' }, data, today, 'https://s', { onDemand: true }).markup.inline_keyboard;
    expect(rows.at(-1)[0].callback_data).toBe('a:a1');
  });
  it('events you organise or are going to count; nothing on → null', () => {
    expect(briefFor({ id: 'c', name: 'Cia' }, data, today, 'https://s').text).toContain('18:00 Gala');
    expect(briefFor({ id: 'z', name: 'Zed' }, data, today, 'https://s')).toBeNull();
  });
});
