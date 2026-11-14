import { describe, it, expect } from 'vitest';
import { NOTIFY_KINDS, wantsNotify, withNotify } from './notifySettings';
import bot from '../../functions/telegramBot.js';

describe('notification settings', () => {
  it('missing means on; false turns one off; morning has its own field', () => {
    expect(wantsNotify({}, 'events')).toBe(true);
    expect(wantsNotify({ notify: { events: false } }, 'events')).toBe(false);
    expect(wantsNotify({ notify: { events: false } }, 'chats')).toBe(true);
    expect(wantsNotify({ morningBrief: false }, 'morning')).toBe(false);
    expect(wantsNotify(null, 'events')).toBe(false);
  });
  it('withNotify keeps the other settings', () => {
    const m = withNotify({ notify: { chats: false } }, 'events', false);
    expect(m.notify).toEqual({ chats: false, events: false });
    expect(withNotify({}, 'morning', false).morningBrief).toBe(false);
  });
  it('the same kinds as the bot', () => {
    expect(NOTIFY_KINDS.map((k) => k.key)).toEqual([...bot.NOTIFY_KINDS.map((k) => k.key), 'morning']);
  });
});

describe('bot languages', () => {
  it('the same three as the bot', async () => {
    const { BOT_LANGS } = await import('./notifySettings');
    const i18n = (await import('../../functions/i18n.js')).default;
    expect(BOT_LANGS.map((l) => l.value)).toEqual(i18n.LANGS);
  });
});
