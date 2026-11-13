// Unit tests for functions/telegramBot.js (the bot's two-way features). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const bot = require('./telegramBot.js');

const NOW = Date.parse('2026-11-13T10:00:00Z'); // 15:00 Tashkent

describe('parseCommand', () => {
  it('reads the command and its text, with or without @botname', () => {
    expect(bot.parseCommand('/thanks@su_bot  @bek great job')).toEqual({ cmd: 'thanks', args: '@bek great job' });
    expect(bot.parseCommand('/IDEA free tea\nin the library')).toEqual({ cmd: 'idea', args: 'free tea\nin the library' });
    expect(bot.parseCommand('/help')).toEqual({ cmd: 'help', args: '' });
    expect(bot.parseCommand('hello')).toBeNull();
  });
});

describe('callback data (untrusted)', () => {
  it('parses approve / deny, check-in and thanks picks', () => {
    expect(bot.parseBotCallback('y:p:p4')).toEqual({ action: 'approve', approve: true, col: 'projects', id: 'p4' });
    expect(bot.parseBotCallback('n:m:m1')).toEqual({ action: 'approve', approve: false, col: 'meetings', id: 'm1' });
    expect(bot.parseBotCallback('h:m1')).toEqual({ action: 'checkIn', id: 'm1' });
    expect(bot.parseBotCallback('t:b')).toEqual({ action: 'thanksPick', id: 'b' });
  });
  it('rejects anything else', () => {
    ['y:x:p4', 'y:p:../x', 'h:', 'z:1', '', 'y:p:a/b'].forEach((d) => expect(bot.parseBotCallback(d)).toBeNull());
  });
  it('buttons stay within Telegram limits', () => {
    const row = bot.approvalButtons('announcements', { id: 'x'.repeat(60) });
    row.forEach((b) => expect(Buffer.byteLength(b.callback_data)).toBeLessThanOrEqual(64));
    expect(bot.approvalButtons('projects', { id: 'bad id' })).toBeNull();
  });
});

describe('approving from Telegram', () => {
  const p = { id: 'p4', title: 'Podcast', status: 'proposed', proposedBy: 'c', proposedTo: 'boss' };
  it('shows the buttons to the routed manager and admins, never the proposer', () => {
    expect(bot.showApprovalButtons('projects', p, 'boss', {})).toBe(true);
    expect(bot.showApprovalButtons('projects', p, 'x', { isAdmin: true })).toBe(true);
    expect(bot.showApprovalButtons('projects', p, 'c', { isAdmin: true })).toBe(false);
    expect(bot.showApprovalButtons('projects', p, 'd', {})).toBe(false);
    expect(bot.showApprovalButtons('announcements', { ...p }, 'boss', {})).toBe(false); // admins only
    expect(bot.showApprovalButtons('projects', { ...p, status: 'todo' }, 'boss', {})).toBe(false);
  });
  it('the routed manager or an admin decides; the app statuses are used', () => {
    expect(bot.decideApproval({ col: 'projects', item: p, approve: true, memberId: 'boss', isAdmin: false }).status).toBe('todo');
    expect(bot.decideApproval({ col: 'meetings', item: p, approve: false, memberId: 'x', isAdmin: true }).status).toBe('cancelled');
    expect(bot.decideApproval({ col: 'events', item: p, approve: false, memberId: 'boss', isAdmin: false }).status).toBe('denied');
  });
  it('refuses everyone else, decided items, own proposals and non-admin announcements', () => {
    expect(bot.decideApproval({ col: 'projects', item: p, approve: true, memberId: 'd', isAdmin: false }).status).toBeNull();
    expect(bot.decideApproval({ col: 'projects', item: { ...p, status: 'todo' }, approve: true, memberId: 'boss', isAdmin: true }).status).toBeNull();
    expect(bot.decideApproval({ col: 'projects', item: { ...p, proposedTo: 'c' }, approve: true, memberId: 'c', isAdmin: false }).status).toBeNull();
    expect(bot.decideApproval({ col: 'announcements', item: p, approve: true, memberId: 'boss', isAdmin: false }).status).toBeNull();
    expect(bot.decideApproval({ col: 'projects', item: null, approve: true, memberId: 'boss', isAdmin: true }).status).toBeNull();
  });
});

describe('replying to a chat from Telegram', () => {
  const item = { assignedMembers: ['b', 'c@x.com'], createdBy: 'boss' };
  const entry = { member: 'b', at: NOW - 3600e3 };
  it('allows the chat member the notification was sent to', () => {
    expect(bot.chatReplyDenial({ mapEntry: entry, kind: 'projects', item, member: { id: 'b' }, isAdmin: false, now: NOW })).toBeNull();
    // listed by email
    expect(bot.chatReplyDenial({ mapEntry: { member: 'c', at: NOW }, kind: 'projects', item, member: { id: 'c', email: 'C@x.com' }, isAdmin: false, now: NOW })).toBeNull();
  });
  it('refuses someone else, old notifications, removed members and gone chats', () => {
    expect(bot.chatReplyDenial({ mapEntry: entry, kind: 'projects', item, member: { id: 'e' }, isAdmin: false, now: NOW })).toBe('unknown');
    expect(bot.chatReplyDenial({ mapEntry: { member: 'b', at: NOW - 31 * 864e5 }, kind: 'projects', item, member: { id: 'b' }, isAdmin: false, now: NOW })).toBe('old');
    expect(bot.chatReplyDenial({ mapEntry: entry, kind: 'projects', item: { assignedMembers: [] }, member: { id: 'b' }, isAdmin: false, now: NOW })).toBe('not-member');
    expect(bot.chatReplyDenial({ mapEntry: entry, kind: 'projects', item: null, member: { id: 'b' }, isAdmin: true, now: NOW })).toBe('gone');
  });
  it('builds a message like the app, marked as sent from Telegram', () => {
    expect(bot.chatReplyMessage({ id: 'b', name: 'Bek' }, '  On it! ')).toEqual({ author: 'b', authorName: 'Bek', text: 'On it!', mentions: [], via: 'telegram' });
  });
});

describe('/idea and /thanks', () => {
  const members = [
    { id: 'b', name: 'Bek Tursunov', telegram: '@bek_t' },
    { id: 'c', name: 'Cia Rahimova', telegram: 'https://t.me/cia_r' },
    { id: 'a1', name: 'Ali Karimov' }, { id: 'a2', name: 'Ali Usmonov', department: 'Events' },
    { id: 'g', name: 'Gone', status: 'archived', telegram: '@gone' },
  ];
  it('an idea becomes a pending suggestion by its author', () => {
    const s = bot.ideaSuggestion({ id: 'b', name: 'Bek', email: 'b@x.com' }, 'Free tea\nin the library', NOW);
    expect(s).toMatchObject({ id: `sug-${NOW}`, author: 'b', title: 'Free tea', message: 'Free tea\nin the library', status: 'pending' });
  });
  it('finds people by @username (any profile format) or by name', () => {
    expect(bot.findThanksTarget(members, '@cia_r for the posters', 'b')).toEqual({ candidates: [members[2 - 1]], message: 'for the posters' });
    expect(bot.findThanksTarget(members, 'Bek Tursunov: you rock', 'c').candidates.map((m) => m.id)).toEqual(['b']);
    expect(bot.findThanksTarget(members, 'bek thanks!', 'c')).toEqual({ candidates: [members[0]], message: 'thanks!' });
    expect(bot.findThanksTarget(members, 'Ali for the hall', 'b').candidates.map((m) => m.id)).toEqual(['a1', 'a2']);
  });
  it('never matches yourself, former members or nobody', () => {
    expect(bot.findThanksTarget(members, '@bek_t hi', 'b').candidates).toEqual([]);
    expect(bot.findThanksTarget(members, '@gone hi', 'b').candidates).toEqual([]);
    expect(bot.findThanksTarget(members, 'Zed hi', 'b').candidates).toEqual([]);
    expect(bot.findThanksTarget(members, '', 'b').candidates).toEqual([]);
  });
  it('thanks use the app’s once-a-day id', () => {
    expect(bot.thanksKudos({ id: 'b', name: 'Bek' }, { id: 'c' }, 'ty', '20261113')).toEqual({
      id: 'b_c_general_20261113',
      data: { from: 'b', fromName: 'Bek', to: 'c', kind: 'general', itemId: '20261113', itemTitle: '', message: 'ty', via: 'telegram' },
    });
    expect(bot.thanksPickButtons(members.slice(2, 4)).map((r) => r[0].callback_data)).toEqual(['t:a1', 't:a2']);
  });
});

describe('meeting check-in', () => {
  const m = { id: 'm1', title: 'Weekly sync', date: '2026-11-13', startTime: '15:10', status: 'upcoming', attendees: ['b'], organizer: 'boss' };
  it('prompts once, within 20 minutes of a live meeting', () => {
    expect(bot.shouldSendCheckIn(m, NOW)).toBe(true);
    expect(bot.shouldSendCheckIn({ ...m, startTime: '15:30' }, NOW)).toBe(false);
    expect(bot.shouldSendCheckIn({ ...m, startTime: '14:55' }, NOW)).toBe(false);
    expect(bot.shouldSendCheckIn({ ...m, checkInSentAt: 'x' }, NOW)).toBe(false);
    expect(bot.shouldSendCheckIn({ ...m, status: 'cancelled' }, NOW)).toBe(false);
    expect(bot.meetingPeople(m)).toEqual(['b', 'boss']);
  });
  it('attendees and the organiser check in around the start', () => {
    expect(bot.decideCheckIn({ meeting: m, memberId: 'b', nowMs: NOW }).add).toBe(true);
    expect(bot.decideCheckIn({ meeting: m, memberId: 'boss', nowMs: NOW + 2 * 3600e3 }).add).toBe(true);
    expect(bot.decideCheckIn({ meeting: m, memberId: 'c', nowMs: NOW }).add).toBe(false);
    expect(bot.decideCheckIn({ meeting: m, memberId: 'b', nowMs: NOW - 3600e3 }).add).toBe(false);
    expect(bot.decideCheckIn({ meeting: { ...m, present: ['b'] }, memberId: 'b', nowMs: NOW }).add).toBe(false);
  });
});

describe('new action items', () => {
  const a = { createdBy: 'boss', assignee: 'b', createdAt: new Date(NOW - 60e3).toISOString(), text: 'Book the hall', meetingTitle: 'Sync' };
  it('notifies the assignee of the caller’s own fresh action', () => {
    expect(bot.shouldNotifyAssignment({ action: a, callerId: 'boss', nowMs: NOW })).toBe(true);
    expect(bot.shouldNotifyAssignment({ action: a, callerId: 'b', nowMs: NOW })).toBe(false);
    expect(bot.shouldNotifyAssignment({ action: { ...a, assignee: 'boss' }, callerId: 'boss', nowMs: NOW })).toBe(false);
    expect(bot.shouldNotifyAssignment({ action: a, callerId: 'boss', nowMs: NOW + 20 * 60e3 })).toBe(false);
    expect(bot.shouldNotifyAssignment({ action: { ...a, taskId: 't' }, callerId: 'boss', nowMs: NOW })).toBe(false);
  });
  it('escapes what members wrote', () => {
    expect(bot.actionAssignedText({ ...a, text: '<b>x</b>' }, 'A & B', 'https://s')).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});

describe('the SU group', () => {
  it('posts only when linked and switched on', () => {
    expect(bot.groupTarget({ linked: true }, { chatId: -100 }, 'postEvents')).toBe('-100');
    expect(bot.groupTarget({ linked: true, postEvents: false }, { chatId: -100 }, 'postEvents')).toBeNull();
    expect(bot.groupTarget({ linked: false }, { chatId: -100 }, 'postEvents')).toBeNull();
    expect(bot.groupTarget({ linked: true }, null, 'postEvents')).toBeNull();
  });
  it('announcements: published only, by their author or an admin', () => {
    const a = { status: 'published', author: 'b' };
    expect(bot.mayPostAnnouncement(a, 'b', false)).toBe(true);
    expect(bot.mayPostAnnouncement(a, 'c', false)).toBe(false);
    expect(bot.mayPostAnnouncement(a, 'c', true)).toBe(true);
    expect(bot.mayPostAnnouncement({ ...a, status: 'proposed' }, 'c', true)).toBe(false);
    expect(bot.groupAnnouncementText({ id: 'n1', title: 'A<b>', content: 'x & y' }, 'https://s')).toContain('A&lt;b&gt;');
  });
  it('recognises group chats', () => {
    expect(bot.isGroupChat({ type: 'supergroup' })).toBe(true);
    expect(bot.isGroupChat({ type: 'private' })).toBe(false);
  });
});

describe('/guide', () => {
  it('is a command, listed in /help and the bot menu', () => {
    expect(bot.parseCommand('/guide')).toEqual({ cmd: 'guide', args: '' });
    expect(bot.HELP_TEXT).toContain('/guide');
    expect(bot.BOT_COMMANDS.map((c) => c.command)).toContain('guide');
    expect(bot.GUIDE_PATH).toBe('/SU-Dashboard-Guide.pdf');
  });
});
