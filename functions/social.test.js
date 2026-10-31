// Unit tests for functions/social.js (kudos + birthday notifications). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { kudosText, birthdayOn, birthdayMessages, birthdayLogId, KUDOS_ID_RE } = require('./social.js');

describe('kudosText', () => {
  it('escapes and clips everything user-written', () => {
    expect(kudosText({ fromName: 'A & B', itemTitle: '<Fair>', message: 'great <b>job</b>' }))
      .toBe('🙏 <b>A &amp; B</b> thanked you for <b>&lt;Fair&gt;</b>\n“great &lt;b&gt;job&lt;/b&gt;”');
    expect(kudosText({ fromName: 'Ali' })).toBe('🙏 <b>Ali</b> thanked you');
  });
  it('id pattern', () => {
    expect(KUDOS_ID_RE.test('a_b_tasks_p1.t9')).toBe(true);
    expect(KUDOS_ID_RE.test('a/b')).toBe(false);
  });
});

describe('birthdays', () => {
  const NOW = Date.parse('2026-11-07T05:00:00Z'); // 10:00 Tashkent
  const members = [
    { id: 'mia', name: 'Mia Rahimova', birthDate: '2004-11-07', department: 'Events', telegramChatId: '1' },
    { id: 'bob', name: 'Bob', department: 'Events', telegramChatId: '2' },
    { id: 'eve', name: 'Eve', department: 'Events' },                       // not linked
    { id: 'old', name: 'Old', department: 'Events', telegramChatId: '3', status: 'archived' },
    { id: 'zed', name: 'Zed', department: 'Marketing', telegramChatId: '4' },
    { id: 'gone', name: 'Gone', birthDate: '2004-11-07', status: 'archived', telegramChatId: '5' },
  ];
  it('greets the person and their linked, active department colleagues', () => {
    const out = birthdayMessages(members, NOW);
    expect(out).toHaveLength(1);
    expect(out[0].birthdayId).toBe('mia');
    expect(out[0].sends.map((s) => s.uid)).toEqual(['mia', 'bob']);
    expect(out[0].sends[0].text).toContain('Happy birthday, Mia!');
    expect(out[0].sends[1].text).toContain("<b>Mia Rahimova</b>'s birthday");
  });
  it('Tashkent day and once-a-year key', () => {
    expect(birthdayOn({ birthDate: '2004-11-07' }, Date.parse('2026-11-06T19:30:00Z'))).toBe(true);
    expect(birthdayLogId('mia', NOW)).toBe('mia_2026');
  });
});
