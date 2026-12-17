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
    expect(bot.parseBotCallback('q:tips')).toEqual({ action: 'tipsOff' });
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

describe('the bot answers in the member\'s language', () => {
  const i18n = require('./i18n.js');
  it('/help in English, Uzbek and Russian — the same commands in each', () => {
    expect(bot.helpText('en')).toBe(bot.HELP_TEXT);
    expect(bot.helpText('ru')).toContain('Что я умею');
    expect(bot.helpText('uz')).toContain('Men nima qila olaman');
    const cmds = (s) => s.match(/\/[a-z]+/g);
    expect(cmds(bot.helpText('ru'))).toEqual(cmds(bot.HELP_TEXT));
    expect(cmds(bot.helpText('uz'))).toEqual(cmds(bot.HELP_TEXT));
  });
  it('every reply, /start and digest text exists in all three languages', () => {
    const keys = ['help.', 'r.', 'res.', 'start.', 'dg.', 'wel.', 'hn.', 'rg.', 'n.joined', 'btn.openChat', 'btn.dashboard', 'btn.noTips', 'set.alreadyDecided'];
    for (const lang of ['uz', 'ru']) {
      for (const k of i18n.keysOf('en').filter((k) => keys.some((p) => k.startsWith(p)))) {
        expect(i18n.keysOf(lang), `${lang} ${k}`).toContain(k);
      }
    }
  });
  it('decisions reply in the presser\'s language', () => {
    const item = { status: 'proposed', title: 'Fair', proposedTo: 'm' };
    expect(bot.decideApproval({ col: 'events', item, approve: true, memberId: 'm', isAdmin: false, lang: 'ru' }).reply).toBe('✅ Одобрено: «Fair».');
    expect(bot.decideApproval({ col: 'events', item, approve: true, memberId: 'm', isAdmin: false }).reply).toBe('✅ Approved “Fair”.');
    expect(bot.decideCheckIn({ meeting: null, memberId: 'm', nowMs: NOW, lang: 'uz' }).reply).toBe('Bu uchrashuv endi bo‘lmaydi.');
    expect(bot.chatReplyRefusal('gone', 'ru')).toBe('Этого чата больше нет.');
    expect(bot.CHAT_REPLY_REFUSAL.gone).toBe('That chat no longer exists.');
  });
  it('the proposer hears the outcome in their language', () => {
    const args = { col: 'events', item: { title: 'Fair' }, approved: true, deciderName: 'Ali', siteUrl: 'https://x', route: '/app/events' };
    expect(bot.approvalResultText(args)).toContain('✅ Your event proposal <b>Fair</b> was approved by Ali.');
    expect(bot.approvalResultText({ ...args, lang: 'uz', approved: false })).toContain('❌ Taklifingiz tasdiqlanmadi: <b>Fair</b> (Ali).');
  });
  it('an unlinked person gets their Telegram app\'s language, if it is one of ours', () => {
    expect(i18n.langFromCode('ru')).toBe('ru');
    expect(i18n.langFromCode('uz-UZ')).toBe('uz');
    expect(i18n.langFromCode('de')).toBe('en');
    expect(i18n.langFromCode(undefined)).toBe('en');
  });
});

describe('notification settings', () => {
  it('missing means on; the morning message keeps its own field', () => {
    expect(bot.wants({}, 'chats')).toBe(true);
    expect(bot.wants({ notify: { chats: false } }, 'chats')).toBe(false);
    expect(bot.wants({ morningBrief: false }, 'morning')).toBe(false);
    expect(bot.wants(null, 'events')).toBe(false);
  });
  it('toggles one setting at a time, from buttons the bot built', () => {
    expect(bot.toggleSetting({}, 'events')).toEqual({ 'notify.events': false });
    expect(bot.toggleSetting({ notify: { events: false } }, 'events')).toEqual({ 'notify.events': true });
    expect(bot.toggleSetting({}, 'morning')).toEqual({ morningBrief: false });
    const rows = bot.settingsKeyboard({ notify: { chats: false } }).inline_keyboard;
    expect(rows.find((r) => r[0].callback_data === 's:chats')[0].text).toContain('off');
    expect(bot.parseBotCallback('s:chats')).toEqual({ action: 'setting', key: 'chats' });
    expect(bot.parseBotCallback('s:isAdmin')).toBeNull();
  });
});

describe('applications from Telegram', () => {
  it('two steps, and only valid ids', () => {
    expect(bot.applicationButtons('uid1').inline_keyboard[0].map((b) => b.callback_data)).toEqual(['A:uid1', 'B:uid1']);
    expect(bot.applicationConfirm('uid1', true).inline_keyboard[0][0].callback_data).toBe('C:uid1');
    expect(bot.parseBotCallback('D:uid1')).toEqual({ action: 'application', step: 'D', id: 'uid1' });
    expect(bot.parseBotCallback('F:uid1')).toBeNull();
    expect(bot.applicationButtons('bad id')).toBeNull();
  });
  it('builds the member from an allowlist: never Admin, only a real department and an active manager', () => {
    const m = bot.memberDataFromApplication(
      { name: ' Zarina ', email: 'Z@x.com', department: 'Events', role: 'Admin', reportsTo: 'gone', telegramChatId: '9', isAdmin: true, skills: 'a, b' },
      ['Events'], ['boss'],
    );
    expect(m).toMatchObject({ name: 'Zarina', email: 'Z@x.com', username: 'z', department: 'Events', role: 'Member', reportsTo: null, skills: ['a', 'b'] });
    expect(m).not.toHaveProperty('telegramChatId');
    expect(m).not.toHaveProperty('isAdmin');
    expect(bot.memberDataFromApplication({ department: 'Old' }, ['Events'], []).department).toBe('');
  });
});

describe('event reminder, 2 hours before', () => {
  const e = { id: 'e1', title: 'Gala', date: '2026-11-13', time: '16:30', status: 'upcoming', location: 'Main Hall', city: 'Tashkent', going: ['b'] };
  it('within 2 hours of a live event, once', () => {
    expect(bot.shouldRemindEvent(e, NOW)).toBe(true); // 15:00 → 16:30
    expect(bot.shouldRemindEvent({ ...e, time: '18:00' }, NOW)).toBe(false);
    expect(bot.shouldRemindEvent({ ...e, time: '14:00' }, NOW)).toBe(false);
    expect(bot.shouldRemindEvent({ ...e, reminder2hSentAt: 'x' }, NOW)).toBe(false);
    expect(bot.shouldRemindEvent({ ...e, status: 'cancelled' }, NOW)).toBe(false);
  });
  it('with the place and a map link', () => {
    const t = bot.eventReminderText(e, 'https://s');
    expect(t).toContain('Today at 16:30');
    expect(bot.mapButton(e)[0].url).toContain('maps/search/?api=1&query=Main%20Hall%2C%20Tashkent');
    expect(bot.mapButton({ id: 'x' })).toBeNull(); // no place, no map
    expect(bot.eventReminderText(e, 'https://s', 'ru')).toContain('Сегодня в 16:30');
  });
});

describe('meeting minutes', () => {
  const m = { id: 'm1', title: 'Sync', date: '2026-11-13', startTime: '10:00', endTime: '11:00', status: 'upcoming', notes: 'Budget <ok>' };
  it('when completed, or 2 hours after the end; once', () => {
    expect(bot.shouldSendMinutes({ ...m, status: 'completed' }, NOW)).toBe(true);
    expect(bot.shouldSendMinutes(m, NOW)).toBe(true); // ended 11:00, now 15:00
    expect(bot.shouldSendMinutes({ ...m, endTime: '14:00' }, NOW)).toBe(false);
    expect(bot.shouldSendMinutes({ ...m, minutesSentAt: 'x' }, NOW)).toBe(false);
    expect(bot.shouldSendMinutes({ ...m, status: 'cancelled' }, NOW)).toBe(false);
    // Old meetings never get minutes (no burst on the first run), completed or not.
    expect(bot.shouldSendMinutes({ ...m, status: 'completed', date: '2026-10-01' }, NOW)).toBe(false);
    expect(bot.shouldSendMinutes({ ...m, date: '2026-10-01' }, NOW)).toBe(false);
    expect(bot.shouldSendMinutes({ ...m, status: 'completed', date: '' }, NOW)).toBe(false);
  });
  it('the notes and your own action items, escaped', () => {
    const t = bot.minutesText(m, [{ text: 'Book hall', dueDate: '2026-11-20' }], 2, 'https://s');
    expect(t).toContain('Budget &lt;ok&gt;');
    expect(t).toContain('• Book hall (Due Fri 20 Nov');
    expect(t).toContain('Other action items for the team: 2');
    expect(bot.minutesText(m, [], 0, 'https://s', 'uz')).toContain('Uchrashuv natijalari');
  });
});

describe('messages that update themselves', () => {
  it('the group post shows how many are going', () => {
    expect(bot.rsvpCountKeyboard({ id: 'e1' }, 12).inline_keyboard[0][0]).toEqual({ text: "✅ I'm going · 12 going", callback_data: 'g:e1' });
    expect(bot.rsvpCountKeyboard({ id: 'e1' }, 0).inline_keyboard[0][0].text).toBe("✅ I'm going");
  });
  it('the dashboard button opens the Mini App, at a page if given', () => {
    expect(bot.dashboardButton('https://s')).toEqual({ text: '📱 Open dashboard', web_app: { url: 'https://s/tg' } });
    expect(bot.dashboardButton('https://s', '/app/meetings').web_app.url).toBe('https://s/tg?to=%2Fapp%2Fmeetings');
  });
});

describe("can't come, language, meeting reminder", () => {
  const m = { id: 'm1', title: 'Sync', date: '2099-11-16', startTime: '15:00', status: 'upcoming', organizer: 'boss', attendees: ['b', 'boss'] };
  it("only an invited attendee of a live, not-ended meeting; never the organiser", () => {
    expect(bot.parseBotCallback('k:m1')).toEqual({ action: 'cantCome', id: 'm1' });
    expect(bot.decideCantCome({ meeting: m, memberId: 'b', nowMs: Date.now() }).ok).toBe(true);
    expect(bot.decideCantCome({ meeting: m, memberId: 'boss', nowMs: Date.now() }).ok).toBe(false);
    expect(bot.decideCantCome({ meeting: m, memberId: 'c', nowMs: Date.now() }).ok).toBe(false);
    expect(bot.decideCantCome({ meeting: { ...m, status: 'cancelled' }, memberId: 'b', nowMs: Date.now() }).ok).toBe(false);
    expect(bot.decideCantCome({ meeting: { ...m, date: '2020-01-01' }, memberId: 'b', nowMs: Date.now() }).ok).toBe(false);
    expect(bot.cantComeNote('en', 'Bek <b>', m, 'https://s')).toContain('🙅 <b>Bek &lt;b&gt;</b> can');
  });
  it('language buttons: only the three languages', () => {
    expect(bot.parseBotCallback('l:uz')).toEqual({ action: 'language', lang: 'uz' });
    expect(bot.parseBotCallback('l:de')).toBeNull();
    const rows = bot.settingsKeyboard({ lang: 'uz' }).inline_keyboard;
    expect(rows[rows.length - 1].map((b) => b.text)).toEqual(['English', '✓ O‘zbekcha', 'Русский']);
    expect(rows[0][0].text).toBe('🔔 Yangi tadbirlar: yoqilgan');
    expect(bot.settingsText({ lang: 'ru' })).toContain('Что вам присылать');
  });
  it('the meeting reminder names the day and invites a "Can\'t come"', () => {
    const t = bot.meetingReminderText(m, 'https://s');
    expect(t).toContain('⏰ <b>Meeting tomorrow:</b> Sync');
    expect(t).toMatch(/🗓 Mon 16 Nov 2099, 15:00/);
    expect(bot.cantComeButton(m, 'ru')[0]).toEqual({ text: '🙅 Не смогу прийти', callback_data: 'k:m1' });
  });
});
