// Unit tests for functions/groups.js (department Telegram groups). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const g = require('./groups.js');
const bot = require('./telegramBot.js');
const tgActions = require('./telegramActions.js');

const DEPTS = [{ id: 'd1', name: 'Events', headId: 'bek' }, { id: 'd2', name: 'Marketing', headId: 'dav' }, { id: 'd3', name: 'Finance' }];
const bek = { id: 'bek', uid: 'bek', name: 'Bek Tursunov' };
const cia = { id: 'cia', name: 'Cia' };
const MEMBERS = [
  { id: 'bek', name: 'Bek Tursunov', department: 'Events' },
  { id: 'cia', name: 'Cia Rahimova', department: 'Events' },
  { id: 'gul', name: 'Gulnoza', department: 'Events', status: 'archived' },
  { id: 'dav', name: 'Davron', department: 'Marketing' },
];

describe('callback data (w:…)', () => {
  it('parses each step and stays under Telegram\'s 64 bytes', () => {
    expect(g.parseGroupCallback('w:s:-1001234567890')).toEqual({ action: 'group', op: 'start', chatId: '-1001234567890', arg: null });
    expect(g.parseGroupCallback('w:d:-100123:d1')).toMatchObject({ op: 'dept', arg: 'd1' });
    expect(g.parseGroupCallback('w:p:-100123:digest')).toMatchObject({ op: 'post', arg: 'digest' });
    expect(g.parseGroupCallback('w:l:-100123:uz')).toMatchObject({ op: 'lang', arg: 'uz' });
    const menu = g.setupMenu({ chatId: '-1001234567890', deptId: 'd1', department: 'Events', title: 'T' }, DEPTS, { member: bek });
    menu.markup.inline_keyboard.flat().forEach((b) => expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64));
    const pick = g.setupMenu({ chatId: '-1001234567890' }, [{ id: 'x'.repeat(40), name: 'Long' }], { isAdmin: true });
    pick.markup.inline_keyboard.flat().forEach((b) => expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64));
  });
  it('refuses anything else', () => {
    ['w:p:-1:nope', 'w:l:-1:fr', 'w:d:-1', 'w:s:-1:extra', 'w:z:-1', 'w:s:abc', 'g:s:-1', 'w:d:-1:a/b'].forEach((d) => expect(g.parseGroupCallback(d)).toBeNull());
  });
  it("doesn't collide with the other buttons' prefixes", () => {
    expect(tgActions.parseCallbackData('w:s:-100')).toBeNull();
    expect(bot.parseBotCallback('w:s:-100')).toBeNull();
    expect(g.parseGroupCallback('g:e1')).toBeNull();
  });
});

describe('who may set a group up', () => {
  it('admins may do anything, including the main SU group', () => {
    expect(g.setupDenial({ isAdmin: true, member: cia, group: { deptId: 'd2' }, departments: DEPTS, deptId: 'su' })).toBeNull();
  });
  it('a head sets up a new group, and only for their department', () => {
    expect(g.setupDenial({ member: bek, group: {}, departments: DEPTS })).toBeNull();
    expect(g.setupDenial({ member: bek, group: {}, departments: DEPTS, deptId: 'd1' })).toBeNull();
    expect(g.setupDenial({ member: bek, group: {}, departments: DEPTS, deptId: 'd2' })).toBe('not-head');
    expect(g.setupDenial({ member: bek, group: {}, departments: DEPTS, deptId: 'su' })).toBe('admin-only');
  });
  it("a head can't touch another department's group; a non-head nothing", () => {
    expect(g.setupDenial({ member: bek, group: { deptId: 'd2' }, departments: DEPTS })).toBe('not-head');
    expect(g.setupDenial({ member: cia, group: {}, departments: DEPTS })).toBe('not-head');
    expect(g.setupDenial({ member: null, group: {}, departments: DEPTS })).toBe('not-linked');
  });
  it('the head is matched by member id or uid, never by role text', () => {
    expect(g.isHeadOf(DEPTS[0], { id: 'x', uid: 'bek' })).toBe(true);
    expect(g.isHeadOf(DEPTS[2], { id: 'bek', role: 'Head of Finance' })).toBe(false);
  });
});

describe('the setup menu', () => {
  it('asks for the department first: a head sees theirs, an admin all plus the SU option', () => {
    const head = g.setupMenu({ chatId: '-1', title: 'Team' }, DEPTS, { member: bek });
    expect(head.markup.inline_keyboard.flat().map((b) => b.callback_data)).toEqual(['w:d:-1:d1']);
    const adm = g.setupMenu({ chatId: '-1', title: 'Team' }, DEPTS, { isAdmin: true, member: cia });
    expect(adm.markup.inline_keyboard.flat().map((b) => b.callback_data)).toEqual(['w:d:-1:d1', 'w:d:-1:d2', 'w:d:-1:d3', 'w:d:-1:su']);
  });
  it('then shows the switches, language, quiet nights and Save', () => {
    const m = g.setupMenu({ chatId: '-1', title: 'Team <b>', deptId: 'd1', department: 'Events', posts: { digest: false }, lang: 'uz' }, DEPTS, { member: bek });
    const texts = m.markup.inline_keyboard.flat().map((b) => b.text);
    expect(texts).toContain('⬜️ Weekly digest on Monday');
    expect(texts).toContain('✅ New events');
    expect(texts).toContain('● O‘zbekcha');
    expect(texts).toContain('✔️ Save and start');
    expect(m.text).toContain('Team &lt;b&gt;');
  });
  it('applies a press as a patch', () => {
    expect(g.applyGroupOp({ posts: { digest: false } }, { op: 'post', arg: 'digest' }, DEPTS)).toEqual({ posts: { digest: true } });
    expect(g.applyGroupOp({}, { op: 'post', arg: 'events' }, DEPTS)).toEqual({ posts: { events: false } });
    expect(g.applyGroupOp({}, { op: 'dept', arg: 'd1' }, DEPTS)).toEqual({ kind: 'dept', deptId: 'd1', department: 'Events' });
    expect(g.applyGroupOp({}, { op: 'dept', arg: 'nope' }, DEPTS)).toBeNull();
    expect(g.applyGroupOp({}, { op: 'done' }, DEPTS)).toBeNull(); // no department yet
    expect(g.applyGroupOp({ deptId: 'd1' }, { op: 'done' }, DEPTS)).toEqual({ status: 'active' });
    expect(g.applyGroupOp({ quiet: true }, { op: 'quiet' }, DEPTS)).toEqual({ quiet: false });
  });
  it('the confirmation in the group lists what is switched on, in its language', () => {
    expect(g.doneText({ department: 'Events', posts: { digest: false, celebrations: false }, lang: 'en' }, 'Bek Tursunov'))
      .toBe("✅ Set up for the <b>Events</b> department by Bek. I'll post here: new events, new projects, department meetings, announcements, a morning summary.");
    expect(g.doneText({ department: 'Events', lang: 'ru' }, 'Bek')).toContain('для отдела');
  });
  it('the dashboard view never carries the chat id', () => {
    expect(JSON.stringify(g.infoOf({ chatId: '-100', key: 'k', title: 'T', deptId: 'd1' }))).not.toContain('-100');
  });
});

describe('what belongs to a department', () => {
  const ids = g.deptPeople(MEMBERS, 'Events');
  it('active members only', () => {
    expect([...ids].sort()).toEqual(['bek', 'cia']);
  });
  it('new items: anyone on them; meetings only with 3+ people; announcements by their author', () => {
    expect(g.postsTo('projects', { status: 'todo', createdBy: 'dav', assignedMembers: ['cia'] }, ids)).toBe(true);
    expect(g.postsTo('projects', { status: 'proposed', createdBy: 'bek' }, ids)).toBe(false);
    expect(g.postsTo('projects', { status: 'todo', createdBy: 'dav' }, ids)).toBe(false);
    expect(g.postsTo('meetings', { status: 'upcoming', organizer: 'bek', attendees: ['cia'] }, ids)).toBe(false);
    expect(g.postsTo('meetings', { status: 'upcoming', organizer: 'bek', attendees: ['cia', 'dav'] }, ids)).toBe(true);
    expect(g.postsTo('announcements', { status: 'published', author: 'cia' }, ids)).toBe(true);
    expect(g.postsTo('events', { status: 'upcoming', organizer: 'gul' }, ids)).toBe(false);
  });
  it('a group gets a post kind only once active, for a department, and switched on', () => {
    expect(g.wantsPost({ status: 'active', deptId: 'd1' }, 'events')).toBe(true);
    expect(g.wantsPost({ status: 'active', deptId: 'd1', posts: { events: false } }, 'events')).toBe(false);
    expect(g.wantsPost({ status: 'pending', deptId: 'd1' }, 'events')).toBe(false);
    expect(g.wantsPost({ status: 'active', kind: 'su', deptId: 'd1' }, 'events')).toBe(false);
  });
});

describe('summaries', () => {
  const group = { department: 'Events', lang: 'en' };
  const data = {
    tasks: [
      { title: 'Print posters', assignedTo: 'bek', dueDate: '2026-11-12', projectTitle: 'Fair' },
      { title: 'Book stalls', assignedTo: 'cia', dueDate: '2026-11-13' },
      { title: 'Later', assignedTo: 'cia', dueDate: '2026-11-17' },
      { title: 'Someday', assignedTo: 'cia' },
      { title: 'Done one', assignedTo: 'cia', dueDate: '2026-11-13', status: 'done' },
      { title: 'Marketing thing', assignedTo: 'dav', dueDate: '2026-11-13' },
    ],
    meetings: [
      { title: 'Big sync', date: '2026-11-13', startTime: '15:00', status: 'upcoming', organizer: 'bek', attendees: ['cia', 'dav'] },
      { title: 'One to one', date: '2026-11-13', startTime: '16:00', status: 'upcoming', organizer: 'bek', attendees: ['cia'] },
    ],
    events: [{ title: 'Gala', date: '2026-11-15', time: '18:00', status: 'upcoming', organizer: 'cia' }],
  };
  const args = { group, members: MEMBERS, data, today: '2026-11-13', weekEnd: '2026-11-19', siteUrl: 'https://x', nowMs: Date.parse('2026-11-13T05:00:00Z') };
  it('today: due today or overdue, group meetings, no one-to-ones, no other departments', () => {
    const s = g.deptSummary({ ...args, range: 'today' });
    expect(s).toContain('Today in Events');
    expect(s).toContain('Print posters — Bek · overdue · Fair');
    expect(s).toContain('Book stalls — Cia · today');
    expect(s).toContain('15:00 Big sync');
    ['Later', 'Someday', 'Done one', 'Marketing thing', 'One to one', 'Gala'].forEach((x) => expect(s).not.toContain(x));
  });
  it('week: the next 7 days, with dates', () => {
    const s = g.deptSummary({ ...args, range: 'week' });
    expect(s).toContain('Later — Cia · Tue 17 Nov');
    expect(s).toContain('Sun 15 Nov 18:00 Gala');
  });
  it('tasks: every open task of the department', () => {
    const s = g.deptSummary({ ...args, range: 'tasks' });
    expect(s).toContain('Someday — Cia');
    expect(s).not.toContain('Big sync');
  });
  it('nothing: no post, or a short answer when asked', () => {
    expect(g.deptSummary({ ...args, data: {}, range: 'today' })).toBeNull();
    expect(g.deptSummary({ ...args, data: {}, range: 'today', onDemand: true, group: { department: 'Events', lang: 'uz' } })).toContain('bugun');
  });
  it('names are escaped', () => {
    expect(g.kudosGroupText(group, 'A <b>', 'Bek', '<i>hi</i>')).toBe('🙏 <b>A &lt;b&gt;</b> thanked <b>Bek</b>\n“&lt;i&gt;hi&lt;/i&gt;”');
  });
});
