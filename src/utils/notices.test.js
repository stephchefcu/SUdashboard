import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { isNoticeLive, noticeState, liveNotices, nextNoticeChange, toLocalInput, fromLocalInput } from './notices';

const require = createRequire(import.meta.url);
const server = require('../../functions/noticeBoard.js');

const NOW = Date.parse('2026-12-09T10:00:00Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();

describe('dashboard notices', () => {
  const cases = [
    [{ title: 'Now', startsAt: iso(-1) }, true],
    [{ title: 'Until later', startsAt: iso(-1), endsAt: iso(2) }, true],
    [{ title: 'Ended', startsAt: iso(-3), endsAt: iso(-1) }, false],
    [{ title: 'Scheduled', startsAt: iso(1) }, false],
    [{ title: 'No start uses createdAt', createdAt: iso(-1) }, true],
    [{ title: 'Ends exactly now', startsAt: iso(-1), endsAt: iso(0) }, false],
    [{ title: '', startsAt: iso(-1) }, false],
    [null, false],
  ];
  it('the app and the server agree on what is showing', () => {
    for (const [n, live] of cases) {
      expect(isNoticeLive(n, NOW)).toBe(live);
      expect(server.isNoticeLive(n, NOW)).toBe(live);
    }
  });
  it('states for the admin list', () => {
    expect(noticeState({ title: 'a', startsAt: iso(-1) }, NOW)).toBe('live');
    expect(noticeState({ title: 'a', startsAt: iso(1) }, NOW)).toBe('scheduled');
    expect(noticeState({ title: 'a', startsAt: iso(-3), endsAt: iso(-1) }, NOW)).toBe('ended');
  });
  it('important first, then newest; the clock wakes at the next start or end', () => {
    const list = [
      { id: 'a', title: 'Old info', tone: 'info', startsAt: iso(-5) },
      { id: 'b', title: 'New info', tone: 'info', startsAt: iso(-1), endsAt: iso(3) },
      { id: 'c', title: 'Important', tone: 'important', startsAt: iso(-9) },
      { id: 'd', title: 'Later', startsAt: iso(2) },
    ];
    expect(liveNotices(list, NOW).map((n) => n.id)).toEqual(['c', 'b', 'a']);
    expect(nextNoticeChange(list, NOW)).toBe(Date.parse(iso(2)));
    expect(nextNoticeChange([], NOW)).toBeNull();
  });
  it('datetime-local values round-trip', () => {
    const v = toLocalInput('2026-12-09T10:30:00.000Z');
    expect(v).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromLocalInput(v)).toBe('2026-12-09T10:30:00.000Z');
    expect(fromLocalInput('')).toBeNull();
  });
  it('Telegram: once, only when ticked and showing; the text is escaped', () => {
    expect(server.shouldSendNotice({ title: 'x', startsAt: iso(-1), telegram: true }, NOW)).toBe(true);
    expect(server.shouldSendNotice({ title: 'x', startsAt: iso(-1), telegram: true, telegramSentAt: iso(-1) }, NOW)).toBe(false);
    expect(server.shouldSendNotice({ title: 'x', startsAt: iso(1), telegram: true }, NOW)).toBe(false);
    expect(server.shouldSendNotice({ title: 'x', startsAt: iso(-1) }, NOW)).toBe(false);
    const t = server.noticeText({ title: '<b>Exams</b>', body: 'A & B', tone: 'important' }, 'https://x.app', 'From the SU');
    expect(t).toContain('❗️ <b>&lt;b&gt;Exams&lt;/b&gt;</b>');
    expect(t).toContain('A &amp; B');
    expect(t).toContain('🔗 <b>Open in dashboard</b>\nhttps://x.app/app');
  });
});
