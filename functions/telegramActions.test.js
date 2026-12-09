// Unit tests for functions/telegramActions.js (Telegram inline buttons). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const {
  parseCallbackData, isRsvpOpen, rsvpButton, joinButton, keyboard, memberDenialReason, decidePress, snoozeButton,
  eventAnnouncementText, mayAnnounce,
  taskDoneButton, shouldRemindTask, taskReminderText, decideTaskDone, progressFromTasks,
} = require('./telegramActions.js');

describe('parseCallbackData (untrusted input)', () => {
  it('parses the two actions', () => {
    expect(parseCallbackData('g:event-123')).toEqual({ action: 'rsvp', id: 'event-123' });
    expect(parseCallbackData('j:p_9')).toEqual({ action: 'join', id: 'p_9' });
  });
  it('rejects unknown actions, path tricks and junk', () => {
    for (const bad of ['w:1', 'x:', 'z:p1', 'z:p1:t/2', 'g:', 'g:../members/x', 'g:a/b', 'j:a b', '', null, 'g:' + 'a'.repeat(61), 'gj:1']) {
      expect(parseCallbackData(bad)).toBeNull();
    }
  });
});

describe('snooze (remind me tomorrow)', () => {
  it('parses task and action snoozes, builds buttons in the member\'s language', () => {
    expect(parseCallbackData('z:p1:t1')).toEqual({ action: 'snooze', kind: 'task', projectId: 'p1', id: 't1' });
    expect(parseCallbackData('x:a1')).toEqual({ action: 'snooze', kind: 'action', id: 'a1' });
    expect(snoozeButton({ projectId: 'p1', task: { id: 't1' } }, 'ru')[0]).toEqual({ text: '⏰ Напомнить завтра', callback_data: 'z:p1:t1' });
    expect(snoozeButton({ action: { id: 'a1' } })[0].callback_data).toBe('x:a1');
    expect(snoozeButton({ projectId: 'p'.repeat(40), task: { id: 't'.repeat(40) } })).toBeNull(); // over 64 bytes
  });
  it('a snoozed reminder says "Reminder" and when it is due', () => {
    const text = taskReminderText({ title: 'Posters', dueDate: '2026-11-16' }, { id: 'p1', title: 'Fair' }, 'https://x', 'en', { snoozed: true });
    expect(text).toContain('📝 <b>Reminder:</b> Posters');
    expect(text).toContain('⏳ Due Mon 16 Nov');
  });
});

describe('buttons', () => {
  it('fit Telegram\'s 64-byte callback_data limit and carry the id', () => {
    const row = rsvpButton({ id: 'e'.repeat(60) });
    expect(Buffer.byteLength(row[0].callback_data)).toBeLessThanOrEqual(64);
    expect(joinButton({ id: 'p1', title: 'A very long project title that keeps going on' })[0])
      .toEqual({ text: '🙋 Join: A very long project title t…', callback_data: 'j:p1' });
  });
  it('can name the event (digest lists several)', () => {
    expect(rsvpButton({ id: 'e1', title: 'Freshers Fair' }, { withTitle: true })[0].text).toBe('✅ Going: Freshers Fair');
  });
  it('are omitted for items without a safe id', () => {
    expect(rsvpButton({ id: 'a/b' })).toBeNull();
    expect(joinButton({})).toBeNull();
    expect(keyboard([null, null])).toBeUndefined();
    expect(keyboard([rsvpButton({ id: 'e1' })])).toEqual({ inline_keyboard: [[{ text: "✅ I'm going", callback_data: 'g:e1' }]] });
  });
});

describe('isRsvpOpen', () => {
  it('only live events that are not in the past', () => {
    expect(isRsvpOpen({ status: 'upcoming', date: '2026-10-13' }, '2026-10-07')).toBe(true);
    expect(isRsvpOpen({ status: 'upcoming', date: '2026-10-01' }, '2026-10-07')).toBe(false);
    expect(isRsvpOpen({ status: 'proposed', date: '2026-10-13' }, '2026-10-07')).toBe(false);
    expect(isRsvpOpen({ status: 'cancelled', date: '2026-10-13' }, '2026-10-07')).toBe(false);
    expect(isRsvpOpen({ title: 'legacy, no status or date' }, '2026-10-07')).toBe(true);
  });
});

describe('memberDenialReason (same bar as isApproved())', () => {
  const ok = { disabled: false, customClaims: { approved: true } };
  it('allows an active approved member (or admin)', () => {
    expect(memberDenialReason({ status: 'active' }, ok)).toBeNull();
    expect(memberDenialReason({}, { customClaims: { admin: true } })).toBeNull();
  });
  it('refuses unlinked, archived, disabled, unapproved or deleted accounts', () => {
    expect(memberDenialReason(null, ok)).toBe('not-linked');
    expect(memberDenialReason({ status: 'archived' }, ok)).toBe('inactive');
    expect(memberDenialReason({}, { ...ok, disabled: true })).toBe('inactive');
    expect(memberDenialReason({}, { customClaims: {} })).toBe('inactive');
    expect(memberDenialReason({}, null)).toBe('inactive');
  });
});

describe('decidePress', () => {
  const today = '2026-10-07';
  const ev = { id: 'e1', title: 'Freshers Fair', status: 'upcoming', date: '2026-10-13', going: ['org'] };
  it('RSVP toggles the presser only', () => {
    expect(decidePress({ action: 'rsvp', item: ev, memberId: 'mia', todayStr: today }).change).toEqual({ field: 'going', op: 'add' });
    expect(decidePress({ action: 'rsvp', item: { ...ev, going: ['org', 'mia'] }, memberId: 'mia', todayStr: today }).change).toEqual({ field: 'going', op: 'remove' });
  });
  it('RSVP refuses closed or past events', () => {
    expect(decidePress({ action: 'rsvp', item: { ...ev, status: 'archived' }, memberId: 'mia', todayStr: today }).change).toBeNull();
    expect(decidePress({ action: 'rsvp', item: { ...ev, date: '2026-10-01' }, memberId: 'mia', todayStr: today }).change).toBeNull();
  });
  const pj = { id: 'p1', title: 'Charity Run', status: 'todo', assignedMembers: [] };
  it('Join adds the presser to a running project, once', () => {
    expect(decidePress({ action: 'join', item: pj, memberId: 'mia' }).change).toEqual({ field: 'assignedMembers', op: 'add' });
    expect(decidePress({ action: 'join', item: { ...pj, assignedMembers: ['mia'] }, memberId: 'mia' }).change).toBeNull();
  });
  it('Join refuses proposals, finished and archived projects', () => {
    for (const status of ['proposed', 'done', 'archived', 'denied']) {
      expect(decidePress({ action: 'join', item: { ...pj, status }, memberId: 'mia' }).change).toBeNull();
    }
  });
  it('a vanished item or unknown action writes nothing', () => {
    expect(decidePress({ action: 'rsvp', item: null, memberId: 'mia' }).change).toBeNull();
    expect(decidePress({ action: 'nope', item: pj, memberId: 'mia' }).change).toBeNull();
  });
});

describe('eventAnnouncementText', () => {
  it('builds an escaped announcement from the stored event, with a dashboard link', () => {
    const t = eventAnnouncementText({ title: 'Fun & <Games>', date: '2026-10-13', time: '10:00', endTime: '15:00', city: 'Tashkent', branch: 'Main' }, 'https://x.app');
    expect(t).toContain('📅 <b>New event:</b> Fun &amp; &lt;Games&gt;');
    expect(t).toMatch(/🗓 Tue 13 Oct( 2026)?, 10:00–15:00/);
    expect(t).toContain('📍 Tashkent · Main');
    expect(t).toContain('https://x.app/app/events');
    expect(t).not.toContain('\n\n\n');
  });
  it('omits missing lines', () => {
    const t = eventAnnouncementText({ title: 'T' }, 'https://x.app');
    expect(t).not.toContain('🗓');
    expect(t).not.toContain('📍');
  });
});

describe('mayAnnounce', () => {
  const ev = { organizer: 'org', proposedTo: 'mgr', assignedMembers: ['helper'] };
  it('admins and the event\'s own people may trigger it', () => {
    expect(mayAnnounce(ev, 'anyone', true)).toBe(true);
    for (const uid of ['org', 'mgr', 'helper']) expect(mayAnnounce(ev, uid, false)).toBe(true);
  });
  it('an uninvolved member may not', () => {
    expect(mayAnnounce(ev, 'stranger', false)).toBe(false);
    expect(mayAnnounce(null, 'org', false)).toBe(false);
  });
});

describe('task Done button', () => {
  it('round-trips through parseCallbackData', () => {
    const row = taskDoneButton('project-1728000000000', { id: 'task-1728000000001' });
    expect(row[0].text).toBe('✔️ Done');
    expect(parseCallbackData(row[0].callback_data)).toEqual({ action: 'done', projectId: 'project-1728000000000', taskId: 'task-1728000000001' });
  });
  it('is omitted when ids are unsafe or the data would exceed 64 bytes', () => {
    expect(taskDoneButton('p/1', { id: 't1' })).toBeNull();
    expect(taskDoneButton('p'.repeat(40), { id: 't'.repeat(40) })).toBeNull();
  });
  it('rejects malformed done data', () => {
    for (const bad of ['d:p1', 'd:p1:', 'd::t1', 'd:p1:t1:x', 'd:p/1:t1']) expect(parseCallbackData(bad)).toBeNull();
  });
});

describe('shouldRemindTask', () => {
  const t = { title: 'Book hall', status: 'todo', assignedTo: 'mia', dueDate: '2026-10-08' };
  it('reminds an open, assigned task due tomorrow, once', () => {
    expect(shouldRemindTask(t, '2026-10-08')).toBe(true);
    expect(shouldRemindTask({ ...t, dueReminderSentAt: 'x' }, '2026-10-08')).toBe(false);
  });
  it('skips done, unassigned, undated or not-tomorrow tasks', () => {
    expect(shouldRemindTask({ ...t, status: 'done' }, '2026-10-08')).toBe(false);
    expect(shouldRemindTask({ ...t, assignedTo: '' }, '2026-10-08')).toBe(false);
    expect(shouldRemindTask({ ...t, dueDate: undefined }, '2026-10-08')).toBe(false);
    expect(shouldRemindTask(t, '2026-10-09')).toBe(false);
  });
  it('reminder text is escaped and links to the project', () => {
    const txt = taskReminderText({ title: 'A & <B>' }, { id: 'p1', title: 'Run' }, 'https://x.app');
    expect(txt).toContain('📝 <b>Task due tomorrow:</b> A &amp; &lt;B&gt;');
    expect(txt).toContain('https://x.app/app/projects/p1');
  });
});

describe('decideTaskDone', () => {
  const project = { status: 'in-progress', createdBy: 'lead', assignedMembers: ['lead', 'bob'] };
  const task = { title: 'Book hall', status: 'todo', assignedTo: 'mia' };
  it('the assignee or a project party may mark it done', () => {
    expect(decideTaskDone({ task, project, memberId: 'mia' }).done).toBe(true);
    expect(decideTaskDone({ task, project, memberId: 'bob' }).done).toBe(true);
    expect(decideTaskDone({ task, project, memberId: 'lead' }).done).toBe(true);
  });
  it('anyone else may not', () => {
    expect(decideTaskDone({ task, project, memberId: 'eve' }).done).toBe(false);
  });
  it('refuses finished/archived projects, done tasks and missing docs', () => {
    expect(decideTaskDone({ task, project: { ...project, status: 'archived' }, memberId: 'mia' }).done).toBe(false);
    expect(decideTaskDone({ task: { ...task, status: 'done' }, project, memberId: 'mia' }).done).toBe(false);
    expect(decideTaskDone({ task: null, project, memberId: 'mia' }).done).toBe(false);
  });
});

describe('progressFromTasks (same formula as ProjectDetail)', () => {
  it('rounds done / total', () => {
    expect(progressFromTasks([{ status: 'done' }, { status: 'todo' }, { status: 'done' }])).toBe(67);
    expect(progressFromTasks([])).toBeNull();
  });
});

describe('meeting action items', () => {
  const { actionDoneButton, shouldRemindAction, actionReminderText, decideActionDone } = require('./telegramActions.js');
  it('callback data round-trips and rejects junk', () => {
    expect(actionDoneButton({ id: 'act-123_x' })).toEqual([{ text: '✔️ Done', callback_data: 'a:act-123_x' }]);
    expect(parseCallbackData('a:act-123_x')).toEqual({ action: 'actionDone', id: 'act-123_x' });
    expect(parseCallbackData('a:../x')).toBeNull();
    expect(actionDoneButton({ id: 'bad id' })).toBeNull();
  });
  it('reminds once, only open, assigned items due tomorrow', () => {
    const a = { assignee: 'u', dueDate: '2026-11-02', done: false };
    expect(shouldRemindAction(a, '2026-11-02')).toBe(true);
    expect(shouldRemindAction({ ...a, done: true }, '2026-11-02')).toBe(false);
    expect(shouldRemindAction({ ...a, dueReminderSentAt: 'x' }, '2026-11-02')).toBe(false);
    expect(shouldRemindAction({ ...a, assignee: '' }, '2026-11-02')).toBe(false);
    expect(shouldRemindAction(a, '2026-11-03')).toBe(false);
    expect(shouldRemindAction({ ...a, taskId: 't1' }, '2026-11-02')).toBe(false); // the task reminds instead
  });
  it('text is escaped', () => {
    const t = actionReminderText({ text: 'Book <b>hall</b>', meetingTitle: 'Board & co' }, 'https://x');
    expect(t).toContain('Book &lt;b&gt;hall&lt;/b&gt;');
    expect(t).toContain('Board &amp; co');
    expect(t.split('\n').length).toBeGreaterThan(3);
  });
  it('only the assignee or the meeting organiser may tick it', () => {
    const meeting = { organizer: 'org' };
    expect(decideActionDone({ action: { assignee: 'u', text: 'x' }, meeting, memberId: 'u' }).done).toBe(true);
    expect(decideActionDone({ action: { assignee: 'u', text: 'x' }, meeting, memberId: 'org' }).done).toBe(true);
    expect(decideActionDone({ action: { assignee: 'u', text: 'x' }, meeting, memberId: 'z' }).done).toBe(false);
    expect(decideActionDone({ action: { assignee: 'u', done: true }, meeting, memberId: 'u' }).reply).toMatch(/Already/);
    expect(decideActionDone({ action: null, meeting, memberId: 'u' }).done).toBe(false);
    expect(decideActionDone({ action: { assignee: 'u', text: 'Book hall' }, meeting, memberId: 'u', lang: 'ru' }).reply).toBe('✔️ «Book hall» выполнено — отличная работа!');
  });
  it('buttons answer in the presser\'s language', () => {
    const ev = { id: 'e1', title: 'Gala', status: 'upcoming', date: '2099-01-01' };
    expect(decidePress({ action: 'rsvp', item: ev, memberId: 'u', todayStr: '2026-11-13', lang: 'uz' }).reply).toBe('✅ Siz boryapsiz: Gala!');
    expect(decidePress({ action: 'rsvp', item: ev, memberId: 'u', todayStr: '2026-11-13' }).reply).toBe("✅ You're going to Gala!");
    expect(decideTaskDone({ task: { status: 'done' }, project: { status: 'in-progress' }, memberId: 'u', lang: 'ru' }).reply).toBe('Уже выполнено ✔️');
  });
});
