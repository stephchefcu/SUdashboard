// Unit tests for functions/chat.js (chat notifications). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const {
  chatMemberIds, emailRefs, shouldNotify, worthReading, chatRoute, chatNotifyText, badChatRef, NOTIFY_GAP_MS, SEEN_RECENTLY_MS,
} = require('./chat.js');

describe('chatMemberIds (mirrors canUseChat)', () => {
  const emails = new Map([['boss@x.com', 'boss'], ['m2@x.com', 'm2']]);
  it('project: parties by uid or email; "going" ignored', () => {
    const p = { createdBy: 'lead', proposedTo: 'Boss@x.com', assignedMembers: ['m1', 'm2@x.com', 'nobody@x.com'], going: ['g1'] };
    expect(chatMemberIds('projects', p, emails).sort()).toEqual(['boss', 'lead', 'm1', 'm2']);
    expect(emailRefs(p)).toEqual(['boss@x.com', 'm2@x.com', 'nobody@x.com']);
  });
  it('event: organiser and everyone going', () => {
    expect(chatMemberIds('events', { organizer: 'org', going: ['g1', 'g2'] }).sort()).toEqual(['g1', 'g2', 'org']);
    expect(chatMemberIds('events', null)).toEqual([]);
  });
});

describe('shouldNotify', () => {
  const now = 1_000_000_000;
  const member = { telegramChatId: '1' };
  const base = { uid: 'u', authorId: 'a', member, now };
  it('the usual case', () => expect(shouldNotify(base)).toBe(true));
  it('never the author, the unlinked or archived members', () => {
    expect(shouldNotify({ ...base, uid: 'a' })).toBe(false);
    expect(shouldNotify({ ...base, member: {} })).toBe(false);
    expect(shouldNotify({ ...base, member: { telegramChatId: '1', status: 'archived' } })).toBe(false);
  });
  it('at most once per chat per 10 minutes, unless mentioned', () => {
    expect(shouldNotify({ ...base, lastNotifiedAt: now - NOTIFY_GAP_MS + 1000 })).toBe(false);
    expect(shouldNotify({ ...base, lastNotifiedAt: now - NOTIFY_GAP_MS - 1000 })).toBe(true);
    expect(shouldNotify({ ...base, lastNotifiedAt: now - 1000, mentioned: true })).toBe(true);
  });
  it("not while they're looking at the chat", () => {
    expect(shouldNotify({ ...base, seenAt: now - SEEN_RECENTLY_MS + 1000, mentioned: true })).toBe(false);
    expect(shouldNotify({ ...base, seenAt: now - SEEN_RECENTLY_MS - 1000 })).toBe(true);
  });
});

describe('text and routes', () => {
  it('escapes everything user-written and clips long text', () => {
    const t = chatNotifyText({ kind: 'projects', itemTitle: '<b>Fair</b>', authorName: 'A & B', text: 'x'.repeat(400), hasPhoto: true });
    expect(t).toContain('💬 <b>A &amp; B</b> in <b>&lt;b&gt;Fair&lt;/b&gt;</b>');
    expect(t).toContain('📷 Photo');
    expect(t.length).toBeLessThan(400);
    expect(chatNotifyText({ kind: 'events', itemTitle: 'Gala', authorName: 'Ali', text: 'hi', mentioned: true }))
      .toBe('💬 <b>Ali</b> mentioned you in <b>Gala</b>\nhi');
  });
  it('polls say so', () => {
    expect(chatNotifyText({ kind: 'events', itemTitle: 'Gala', authorName: 'Ali', text: '', pollQuestion: 'Fri or <Sat>?' }))
      .toBe('💬 <b>Ali</b> in <b>Gala</b>\n📊 Poll: Fri or &lt;Sat&gt;? — vote in the chat');
  });
  it('routes', () => {
    expect(chatRoute('projects', 'p1')).toBe('/app/projects/p1?tab=chat');
    expect(chatRoute('events', 'e1')).toBe('/app/events?chat=e1');
  });
  it('badChatRef', () => {
    expect(badChatRef({ kind: 'projects', id: 'p1', msgId: 'm1' })).toBeNull();
    expect(badChatRef({ kind: 'members', id: 'p1', msgId: 'm1' })).toBeTruthy();
    expect(badChatRef({ kind: 'events', id: '../x', msgId: 'm1' })).toBeTruthy();
  });
});

describe('worthReading (who the server reads before deciding)', () => {
  it('never skips someone shouldNotify would ping', () => {
    const now = Date.now();
    const member = { telegramChatId: '1', status: 'active' };
    for (const mentioned of [true, false]) {
      for (const lastNotifiedAt of [undefined, now - 1000, now - NOTIFY_GAP_MS - 1]) {
        for (const uid of ['a', 'author']) {
          const would = shouldNotify({ uid, authorId: 'author', member, mentioned, lastNotifiedAt, seenAt: 0, now });
          if (would) expect(worthReading({ uid, authorId: 'author', mentioned, lastNotifiedAt, now })).toBe(true);
        }
      }
    }
  });
  it('skips the author and anyone pinged a moment ago (unless mentioned)', () => {
    const now = Date.now();
    expect(worthReading({ uid: 'x', authorId: 'x', now })).toBe(false);
    expect(worthReading({ uid: 'a', authorId: 'x', lastNotifiedAt: now - 1000, now })).toBe(false);
    expect(worthReading({ uid: 'a', authorId: 'x', lastNotifiedAt: now - 1000, mentioned: true, now })).toBe(true);
  });
});
