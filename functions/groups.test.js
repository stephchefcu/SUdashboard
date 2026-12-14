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
    expect(texts).toContain('⬜️ Morning summary at 8:00'); // off unless switched on
    expect(texts).toContain('● O‘zbekcha');
    expect(texts).toContain('✔️ Save and start');
    expect(m.text).toContain('Team &lt;b&gt;');
  });
  it('applies a press as a patch', () => {
    expect(g.applyGroupOp({ posts: { digest: false } }, { op: 'post', arg: 'digest' }, DEPTS)).toEqual({ posts: { digest: true } });
    expect(g.applyGroupOp({}, { op: 'post', arg: 'events' }, DEPTS)).toEqual({ posts: { events: false } });
    expect(g.applyGroupOp({}, { op: 'post', arg: 'morning' }, DEPTS)).toEqual({ posts: { morning: true } });
    expect(g.applyGroupOp({ posts: { morning: true } }, { op: 'post', arg: 'morning' }, DEPTS)).toEqual({ posts: { morning: false } });
    expect(g.applyGroupOp({}, { op: 'dept', arg: 'd1' }, DEPTS)).toEqual({ kind: 'dept', deptId: 'd1', department: 'Events' });
    expect(g.applyGroupOp({}, { op: 'dept', arg: 'nope' }, DEPTS)).toBeNull();
    expect(g.applyGroupOp({}, { op: 'done' }, DEPTS)).toBeNull(); // no department yet
    expect(g.applyGroupOp({ deptId: 'd1' }, { op: 'done' }, DEPTS)).toEqual({ status: 'active' });
    expect(g.applyGroupOp({ quiet: true }, { op: 'quiet' }, DEPTS)).toEqual({ quiet: false });
  });
  it('the confirmation in the group lists what is switched on, in its language', () => {
    expect(g.doneText({ department: 'Events', posts: { digest: false, celebrations: false }, lang: 'en' }, 'Bek Tursunov'))
      .toBe("✅ Set up for the <b>Events</b> department by Bek. I'll post here: new events, event-day reminders, new projects, department meetings, announcements, Thursday deadlines, Friday wins.");
    expect(g.doneText({ department: 'Events', posts: { morning: true }, lang: 'en' }, 'Bek')).toContain('a morning summary');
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
  it("an item with one of the department's people among others isn't the department's", () => {
    const members = [
      { id: 'm1', uid: 'u-m1', email: 'M1@x.com', department: 'Marketing' },
      { id: 'm2', department: 'Marketing' },
      { id: 'i1', department: 'IT' },
      { id: 'e1', department: 'Events' },
      { id: 'e2', department: 'Events' },
    ];
    const mkt = g.deptRoster(members, 'Marketing');
    const it = g.deptRoster(members, 'IT');
    const live = { status: 'upcoming' };
    // The meeting that went to Marketing's group: one of theirs, two from other departments.
    expect(g.postsTo('meetings', { ...live, organizer: 'i1', attendees: ['m1', 'e1'] }, mkt)).toBe(false);
    // …even when Marketing's person organised it: a meeting is about who's in it.
    expect(g.postsTo('meetings', { ...live, organizer: 'm1', attendees: ['i1', 'e1'] }, mkt)).toBe(false);
    // Mostly Marketing: theirs. Half and half: both departments'.
    expect(g.postsTo('meetings', { ...live, organizer: 'm1', attendees: ['m2', 'e1'] }, mkt)).toBe(true);
    expect(g.postsTo('meetings', { ...live, organizer: 'm1', attendees: ['m2', 'e1', 'e2'] }, mkt)).toBe(true);
    expect(g.postsTo('meetings', { ...live, organizer: 'm1', attendees: ['m2', 'e1', 'e2'] }, it)).toBe(false);
    // One person listed by uid and by email counts once — not as two of Marketing's people.
    expect(g.postsTo('meetings', { ...live, organizer: 'u-m1', attendees: ['m1@x.com', 'i1', 'e1'] }, mkt)).toBe(false);
    expect(g.deptShare({ organizer: 'u-m1', attendees: ['m1@x.com', 'i1'] }, mkt)).toEqual({ owner: true, inDept: 1, total: 2 });
    // Projects and events: run by the department's person, or at least half its people.
    expect(g.postsTo('projects', { status: 'todo', createdBy: 'm1', assignedMembers: ['i1', 'e1', 'e2'] }, mkt)).toBe(true);
    expect(g.postsTo('projects', { status: 'todo', createdBy: 'i1', assignedMembers: ['m1', 'e1', 'e2'] }, mkt)).toBe(false);
    expect(g.postsTo('projects', { status: 'todo', createdBy: 'i1', assignedMembers: ['m1', 'm2'] }, mkt)).toBe(true);
    expect(g.postsTo('events', { ...live, organizer: 'e1', assignedMembers: ['m1', 'e2'] }, mkt)).toBe(false);
    expect(g.postsTo('events', { ...live, organizer: 'e1', assignedMembers: ['m1', 'e2'] }, g.deptRoster(members, 'Events'))).toBe(true);
    // Summaries and the event-day post use the same rule.
    const today = '2026-12-10';
    expect(g.eventsToday([{ id: 'x', date: today, ...live, organizer: 'e1', assignedMembers: ['m1', 'e2'] }], mkt, today)).toEqual([]);
    const summary = g.deptSummary({
      group: { department: 'Marketing', lang: 'en' }, members, range: 'today', today, weekEnd: today, siteUrl: 'https://x', onDemand: true,
      data: { tasks: [], events: [], meetings: [{ id: 'mt', title: 'IT sync', date: today, ...live, organizer: 'i1', attendees: ['m1', 'e1'] }] },
    });
    expect(summary).not.toContain('IT sync');
  });
  it('new items: meetings only with 3+ people; announcements by their author', () => {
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
  it('the morning summary is off unless a group switched it on', () => {
    expect(g.wantsPost({ status: 'active', deptId: 'd1' }, 'morning')).toBe(false);
    expect(g.wantsPost({ status: 'active', deptId: 'd1', posts: { morning: true } }, 'morning')).toBe(true);
    expect(g.wantsPost({ status: 'active', deptId: 'd1', posts: { morning: false } }, 'morning')).toBe(false);
  });
  it('skips the morning summary on Mondays when the weekly digest is on', () => {
    const on = { status: 'active', deptId: 'd1', posts: { morning: true } };
    expect(g.morningSkipped(on, '2026-12-14')).toBe(true); // Monday, digest on (missing = on)
    expect(g.morningSkipped({ ...on, posts: { morning: true, digest: false } }, '2026-12-14')).toBe(false);
    expect(g.morningSkipped(on, '2026-12-15')).toBe(false); // Tuesday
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

describe('event day', () => {
  const ids = new Set(['b']);
  const today = '2026-12-10';
  it("posts the department's live events of today only", () => {
    const evs = [
      { id: 'e1', title: 'Gala', date: today, status: 'upcoming', organizer: 'b', going: ['b', 'c'] },
      { id: 'e2', title: 'Other dept', date: today, status: 'upcoming', organizer: 'z' },
      { id: 'e3', title: 'Tomorrow', date: '2026-12-11', status: 'upcoming', organizer: 'b' },
      { id: 'e4', title: 'Cancelled', date: today, status: 'cancelled', organizer: 'b' },
    ];
    expect(g.eventsToday(evs, ids, today).map((e) => e.id)).toEqual(['e1']);
    const text = g.eventDayText({ lang: 'en' }, { ...evs[0], time: '18:00', location: 'Hall' });
    expect(text).toContain('Today: Gala');
    expect(text).toContain('18:00');
    expect(text).toContain('Going so far: 2');
  });
  it('leaves events out of the morning summary when they get their own post', () => {
    const args = { group: { department: 'Events', lang: 'en' }, members: [{ id: 'b', name: 'Bek', department: 'Events' }], range: 'today', today, weekEnd: today, siteUrl: 'https://x' };
    const data = { tasks: [], meetings: [], events: [{ id: 'e1', title: 'Gala', date: today, status: 'upcoming', organizer: 'b' }] };
    expect(g.deptSummary({ ...args, data })).toContain('Gala');
    expect(g.deptSummary({ ...args, data, skipEvents: true })).toBeNull();
  });
});

describe('/task', () => {
  const ids = new Set(['b', 'c']);
  const projects = [
    { id: 'p1', title: 'Yearbook', status: 'in-progress', assignedMembers: ['b', 'c'] },
    { id: 'p2', title: 'Gala', status: 'todo', createdBy: 'c' },
    { id: 'p3', title: 'Old', status: 'done', assignedMembers: ['b'] },
    { id: 'p4', title: 'Elsewhere', status: 'todo', assignedMembers: ['z'] },
  ];
  it('takes the title from the command or the replied message', () => {
    expect(g.taskFromCommand('', { text: 'Book the hall\nfor Friday' })).toEqual({ title: 'Book the hall', details: 'Book the hall\nfor Friday' });
    expect(g.taskFromCommand('Print posters', null)).toEqual({ title: 'Print posters', details: '' });
    expect(g.taskFromCommand('', null)).toBeNull();
    expect(g.taskFromCommand('', { caption: 'A photo note' }).title).toBe('A photo note');
  });
  it("offers only the department's open projects the sender may write tasks on", () => {
    expect(g.taskProjectChoices(projects, ids, { id: 'b' }, false).map((p) => p.id)).toEqual(['p1']);
    expect(g.taskProjectChoices(projects, ids, { id: 'x', uid: 'c' }, false).map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(g.taskProjectChoices(projects, ids, { id: 'admin' }, true).map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(g.taskProjectChoices(projects, ids, { id: 'q' }, false)).toEqual([]);
  });
  it('a pick counts only from the sender, while fresh, on a project they are still on', () => {
    const pending = { by: 'b', at: 1000 };
    const p1 = projects[0];
    expect(g.decideTaskPick({ pending, pick: '0', member: { id: 'b' }, project: p1, nowMs: 2000 }).ok).toBe(true);
    expect(g.decideTaskPick({ pending, pick: '0', member: { id: 'c' }, project: p1, nowMs: 2000 }).reply).toMatch(/Only the person/);
    expect(g.decideTaskPick({ pending, pick: '0', member: { id: 'b' }, project: p1, nowMs: 1000 + g.TASK_TTL_MS + 1 }).ok).toBe(false);
    expect(g.decideTaskPick({ pending, pick: '0', member: { id: 'b' }, project: projects[2], nowMs: 2000 }).ok).toBe(false);
    expect(g.decideTaskPick({ pending, pick: '0', member: { id: 'b' }, project: projects[1], nowMs: 2000 }).reply).toMatch(/not on that project/);
    expect(g.decideTaskPick({ pending, pick: 'x', member: { id: 'b' }, project: null }).cancel).toBe(true);
    expect(g.decideTaskPick({ pending: null, pick: '0', member: { id: 'b' }, project: p1 }).ok).toBe(false);
  });
  it('parses only well-formed picker buttons', () => {
    expect(g.parseTaskPick('v:abc123def456:2')).toEqual({ action: 'taskPick', id: 'abc123def456', pick: '2' });
    expect(g.parseTaskPick('v:abc123def456:x').pick).toBe('x');
    expect(g.parseTaskPick('v:abc:2')).toBeNull();
    expect(g.parseTaskPick('v:abc123def456:9')).toBeNull();
    const kb = g.taskPickKeyboard('abc123def456', [{ title: 'Yearbook' }]);
    kb.inline_keyboard.flat().forEach((b) => expect(g.parseTaskPick(b.callback_data)).not.toBeNull());
  });
  it("makes a task in the app's own shape", () => {
    const t = g.newGroupTask({ id: 'task-1', title: 'Book the hall', details: 'Book the hall\nFriday', assignee: 'b', dept: 'Events', nowIso: '2026-12-10T10:00:00.000Z' });
    expect(t).toMatchObject({ id: 'task-1', title: 'Book the hall', status: 'todo', assignedTo: 'b', createdAt: '2026-12-10T10:00:00.000Z' });
    expect(t.description).toContain('From the Events Telegram group.');
  });
});

describe('Thursday deadlines and Friday wins', () => {
  const members = [
    { id: 'b', name: 'Bek Tursunov', department: 'Events' },
    { id: 'c', name: 'Cia Rahimova', department: 'Events' },
    { id: 'z', name: 'Zed', department: 'IT' },
  ];
  const group = { department: 'Events', lang: 'en' };
  const thu = '2026-12-10'; // a Thursday
  it('runs Thursday from 12:00 and Friday from 17:00, Tashkent, until 21:00', () => {
    const at = (day, h) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00+05:00`);
    expect(g.weeklyPostDue('deadlines', at(thu, 11))).toBe(false);
    expect(g.weeklyPostDue('deadlines', at(thu, 12))).toBe(true);
    expect(g.weeklyPostDue('deadlines', at(thu, 21))).toBe(false);
    expect(g.weeklyPostDue('wins', at('2026-12-11', 17))).toBe(true);
    expect(g.weeklyPostDue('wins', at(thu, 17))).toBe(false);
    expect(g.mondayOf(thu)).toBe('2026-12-07');
    expect(g.mondayOf('2026-12-07')).toBe('2026-12-07');
    expect(g.mondayOf('2026-12-13')).toBe('2026-12-07');
  });
  const tasks = [
    { title: 'Posters', status: 'todo', assignedTo: 'b', dueDate: '2026-12-15', projectTitle: 'Gala' },
    { title: 'Sound check', status: 'in-progress', assignedTo: 'c', dueDate: '2026-12-20' },
    { title: 'Late one', status: 'todo', assignedTo: 'b', dueDate: '2026-12-01' },
    { title: 'This Friday', status: 'todo', assignedTo: 'b', dueDate: '2026-12-11' },
    { title: 'Other dept', status: 'todo', assignedTo: 'z', dueDate: '2026-12-15' },
    { title: 'Finished', status: 'done', assignedTo: 'b', dueDate: '2026-12-15' },
  ];
  it("lists next week's tasks by name only, and counts what's overdue", () => {
    const text = g.deadlineHeadsUp({ group, members, tasks, today: thu, siteUrl: 'https://x' });
    expect(text).toContain('Due next week');
    expect(text).toContain('<b>2</b>');
    expect(text).toContain('Not started yet: 1');
    expect(text).toContain('Posters');
    expect(text).toContain('Sound check');
    expect(text).not.toContain('This Friday');
    expect(text).not.toContain('Other dept');
    expect(text).toContain('Already overdue: 1');
    expect(text).not.toMatch(/Bek|Cia/);
    expect(g.deadlineHeadsUp({ group, members, tasks: [], today: thu, siteUrl: 'https://x' })).toBeNull();
  });
  it('gives the head who has what, privately', () => {
    const note = g.deadlineHeadNote({ department: 'Events', members, tasks, today: thu });
    expect(note).toContain('Bek — 1 due (1 not started), 1 overdue');
    expect(note).toContain('Cia — 1 due');
    expect(note).not.toContain('Zed');
  });
  it("celebrates the week's work and names only the top finishers", () => {
    const fri = '2026-12-11';
    const data = {
      tasks: [
        { status: 'done', assignedTo: 'b', doneAt: '2026-12-08T05:00:00.000Z' },
        { status: 'done', assignedTo: 'b', doneAt: '2026-12-10T05:00:00.000Z' },
        { status: 'done', assignedTo: 'c', doneAt: '2026-12-09T05:00:00.000Z' },
        { status: 'done', assignedTo: 'c', doneAt: '2026-12-01T05:00:00.000Z' }, // last week
        { status: 'done', assignedTo: 'z', doneAt: '2026-12-09T05:00:00.000Z' }, // other department
        { status: 'todo', assignedTo: 'b' },
      ],
      projects: [{ title: 'Yearbook', status: 'done', completedAt: '2026-12-09T10:00:00.000Z', assignedMembers: ['b'], targetValue: 200, targetUnit: 'copies', actualValue: 240 }],
      events: [{ title: 'Gala', date: '2026-12-09', status: 'archived', organizer: 'c', going: ['b', 'c', 'z'] },
        { title: 'Next week', date: '2026-12-16', status: 'upcoming', organizer: 'c' }],
      kudos: [{ from: 'c', to: 'b' }, { from: 'b', to: 'z' }, { from: 'gone', to: 'c' }],
    };
    const text = g.weeklyWins({ group, members, data, today: fri, siteUrl: 'https://x' });
    expect(text).toContain('Tasks done: <b>3</b>');
    expect(text).toContain('Finished: Yearbook · 🎯 target hit: 240 of 200 copies');
    expect(text).toContain('Held: Gala · 3 went');
    expect(text).not.toContain('Next week');
    expect(text).toContain('Thank-yous: 1');
    expect(text).toContain('🙏 <b>Cia'); // who thanked whom, now that thanks aren't posted one by one
    expect(text).not.toContain('Zed');
    expect(text).toContain('Most tasks done: Bek, Cia');
    expect(g.weeklyWins({ group, members, data: { tasks: [], projects: [], events: [], kudos: [] }, today: fri, siteUrl: 'https://x' })).toBeNull();
  });
});
