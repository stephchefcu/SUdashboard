import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const d = require('./delivery.js');

const at = (h, m = 0) => Date.UTC(2026, 10, 14, h - 5, m); // Tashkent time on Sat 14 Nov 2026
const S = 'https://s';

describe('quiet hours (22:00–08:00 Tashkent)', () => {
  it('quiet at night, not by day', () => {
    expect([d.isQuiet(at(22)), d.isQuiet(at(23, 59)), d.isQuiet(at(3)), d.isQuiet(at(7, 59))]).toEqual([true, true, true, true]);
    expect([d.isQuiet(at(8)), d.isQuiet(at(12)), d.isQuiet(at(21, 59))]).toEqual([false, false, false]);
  });
  it('the next 08:00', () => {
    expect(d.nextMorning(at(23))).toBe(at(32)); // tomorrow 08:00
    expect(d.nextMorning(at(5))).toBe(at(8));
  });
  it('a reminder waits for the morning unless the thing itself is before 08:00', () => {
    expect(d.waitForMorning(at(23), at(33))).toBe(true); // 09:00 tomorrow: wait
    expect(d.waitForMorning(at(5), at(7))).toBe(false); // 07:00 meeting: send now
    expect(d.waitForMorning(at(12), at(13))).toBe(false); // daytime: send
  });
});

describe('the link becomes a button', () => {
  const text = 'Hello\n\n🔗 <b>Open in dashboard</b>\nhttps://s/app/events?open=e1';
  it('a private chat opens it inside Telegram, signed in; a group gets a plain link', () => {
    const own = d.footerToButton(text, { inline_keyboard: [[{ text: 'Go', callback_data: 'g:e1' }]] }, 42, S, 'ru');
    expect(own.text).toBe('Hello');
    expect(own.markup.inline_keyboard).toEqual([
      [{ text: 'Go', callback_data: 'g:e1' }],
      [{ text: '📱 Открыть', web_app: { url: 'https://s/tg?to=%2Fapp%2Fevents%3Fopen%3De1' } }],
    ]);
    expect(d.footerToButton(text, undefined, -100123, S).markup.inline_keyboard).toEqual([[{ text: '📱 Open', url: 'https://s/app/events?open=e1' }]]);
  });
  it('leaves other texts and other sites alone', () => {
    expect(d.footerToButton('Hi', undefined, 1, S)).toEqual({ text: 'Hi', markup: undefined });
    const other = 'x\n\n🔗 <b>Open in dashboard</b>\nhttps://evil.example/app';
    expect(d.footerToButton(other, undefined, 1, S).text).toBe(other);
  });
});

describe('overnight', () => {
  const item = (title, extra = {}) => ({ text: `📋 <b>Project changed:</b> ${title}\n• x\n\n🔗 <b>Open in dashboard</b>\nhttps://s/app/projects/${title}`, ...extra });
  it('the same thing twice is held once (the newer)', () => {
    const list = d.holdItem(d.holdItem([], { key: 'p1', text: 'old' }), { key: 'p1', text: 'new' });
    expect(list.map((x) => x.text)).toEqual(['new']);
  });
  it('buttons that do something stay separate; the rest become one summary', () => {
    const approval = item('P4', { markup: { inline_keyboard: [[{ text: 'Approve', callback_data: 'y:p:p4' }]] } });
    const { single, summary } = d.overnight('en', [item('A'), approval, item('B')], S, 7);
    expect(single).toEqual([approval]);
    expect(summary.text).toBe('🌙 <b>While you were away</b>\n\n• 📋 <b>Project changed:</b> A\n• 📋 <b>Project changed:</b> B');
    expect(summary.markup.inline_keyboard.map((r) => r[0].text)).toEqual(['📱 Project changed: A', '📱 Project changed: B']);
  });
  it('one message alone is sent as it was', () => {
    expect(d.overnight('en', [item('A')], S, 7)).toEqual({ single: [item('A')], summary: null });
  });
});

describe('a chat the bot can no longer reach', () => {
  it('blocked, deactivated or deleted private chats are gone', () => {
    expect(d.chatGone(403, 'Forbidden: bot was blocked by the user', '123')).toBe(true);
    expect(d.chatGone(403, 'Forbidden: user is deactivated', 123)).toBe(true);
    expect(d.chatGone(403, "Forbidden: bot can't initiate conversation with a user", '123')).toBe(true);
    expect(d.chatGone(400, 'Bad Request: chat not found', '123')).toBe(true);
  });
  it('anything else — and every group — is not', () => {
    expect(d.chatGone(400, 'Bad Request: message text is empty', '123')).toBe(false);
    expect(d.chatGone(429, 'Too Many Requests: retry after 5', '123')).toBe(false);
    expect(d.chatGone(401, 'Unauthorized', '123')).toBe(false);
    expect(d.chatGone(403, 'Forbidden: bot was kicked from the group chat', '-100123')).toBe(false);
    expect(d.chatGone(400, 'Bad Request: chat not found', '-100123')).toBe(false);
    expect(d.chatGone(403, '', null)).toBe(false);
  });
});
