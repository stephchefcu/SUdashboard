import { describe, it, expect } from 'vitest';
import { isChatMember, chatPeople, findMentions, isUnread, chatKey, formatMessageTime, dayLabel, sameDay, clockTime, fullTime, messageParts } from './chat';

const project = { createdBy: 'lead', proposedTo: 'boss@x.com', assignedMembers: ['m1', 'm2@x.com', 'Legacy Name'], going: ['g1'] };
const event = { organizer: 'org', going: ['g1'] };

describe('isChatMember (mirrors canUseChat in firestore.rules)', () => {
  it('project: creator, routed manager, assigned by id or email', () => {
    expect(isChatMember('projects', project, { id: 'lead' })).toBe(true);
    expect(isChatMember('projects', project, { id: 'b', email: 'boss@x.com' })).toBe(true);
    expect(isChatMember('projects', project, { id: 'm1' })).toBe(true);
    expect(isChatMember('projects', project, { id: 'm2', email: 'm2@x.com' })).toBe(true);
  });
  it('not by legacy name (the rules can only match uid/email), and "going" is for events only', () => {
    expect(isChatMember('projects', project, { id: 'x', name: 'Legacy Name' })).toBe(false);
    expect(isChatMember('projects', project, { id: 'g1' })).toBe(false);
    expect(isChatMember('events', event, { id: 'g1' })).toBe(true);
    expect(isChatMember('events', event, { id: 'org' })).toBe(true);
  });
  it('admins are in every chat; outsiders and nobody are not', () => {
    expect(isChatMember('events', event, { id: 'a', isAdmin: true })).toBe(true);
    expect(isChatMember('events', event, { id: 'out' })).toBe(false);
    expect(isChatMember('events', event, null)).toBe(false);
    expect(isChatMember('events', null, { id: 'org' })).toBe(false);
  });
});

describe('chatPeople', () => {
  it('lists the chat members, without archived ones', () => {
    const members = [{ id: 'lead', name: 'Lead' }, { id: 'm1', name: 'M1' }, { id: 'm2', email: 'm2@x.com', name: 'M2', status: 'archived' }, { id: 'out', name: 'Out' }];
    expect(chatPeople('projects', project, members).map((m) => m.id)).toEqual(['lead', 'm1']);
  });
});

describe('findMentions', () => {
  const people = [{ id: 'a1', name: 'Ali Valiyev' }, { id: 'a2', name: 'Ali' }, { id: 'n', name: 'Nodira Karimova' }];
  it('matches full and first names, longest first', () => {
    expect(findMentions('@Ali Valiyev can you check?', people)).toEqual(['a1']);
    expect(findMentions('thanks @ali and @Nodira!', people).sort()).toEqual(['a2', 'n']); // "Ali" is someone's full name
    expect(findMentions('@ali', [{ id: 'a1', name: 'Ali Valiyev' }, { id: 'a3', name: 'Ali Karimov' }])).toEqual([]); // ambiguous
  });
  it('needs a word boundary and an @', () => {
    expect(findMentions('@Alisher hi', people)).toEqual([]);
    expect(findMentions('Ali Valiyev hi', people)).toEqual([]);
  });
});

describe('unread + helpers', () => {
  it('isUnread', () => {
    expect(isUnread({ lastAt: 200, lastBy: 'x' }, 100, 'me')).toBe(true);
    expect(isUnread({ lastAt: 200, lastBy: 'me' }, 100, 'me')).toBe(false);
    expect(isUnread({ lastAt: 200, lastBy: 'x' }, 300, 'me')).toBe(false);
    expect(isUnread({ lastAt: { toMillis: () => 500 }, lastBy: 'x' }, undefined, 'me')).toBe(true);
    expect(isUnread(null, 0, 'me')).toBe(false);
  });
  it('chatKey / formatMessageTime', () => {
    expect(chatKey('events', 'e1')).toBe('events_e1');
    const now = new Date(2026, 9, 30, 15, 0).getTime();
    expect(formatMessageTime(new Date(2026, 9, 30, 9, 5).getTime(), now)).toBe('09:05');
    expect(formatMessageTime(new Date(2026, 9, 29, 9, 5).getTime(), now)).toBe('Yesterday 09:05');
    expect(formatMessageTime(new Date(2026, 9, 3, 9, 5).getTime(), now)).toBe('3 Oct 09:05');
  });
});

describe('chat layout helpers', () => {
  const now = new Date(2026, 10, 30, 12, 0).getTime(); // Mon 30 Nov 2026
  it('dayLabel / sameDay / clockTime / fullTime', () => {
    expect(dayLabel(new Date(2026, 10, 30, 8, 0).getTime(), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 10, 29, 23, 0).getTime(), now)).toBe('Yesterday');
    expect(dayLabel(new Date(2026, 10, 23, 9, 0).getTime(), now)).toBe('Mon 23 Nov');
    expect(dayLabel(new Date(2025, 11, 2, 9, 0).getTime(), now)).toBe('Tue 2 Dec 2025');
    expect(sameDay(new Date(2026, 10, 30, 1).getTime(), new Date(2026, 10, 30, 23).getTime())).toBe(true);
    expect(sameDay(new Date(2026, 10, 30, 1).getTime(), new Date(2026, 10, 29, 23).getTime())).toBe(false);
    expect(clockTime(new Date(2026, 10, 30, 9, 5).getTime())).toBe('09:05');
    expect(fullTime(new Date(2026, 10, 30, 9, 5).getTime(), now)).toBe('Today, 09:05');
  });

  it('messageParts: links', () => {
    expect(messageParts('See https://docs.google.com/x?a=1. Thanks')).toEqual([
      { type: 'text', value: 'See ' },
      { type: 'link', value: 'https://docs.google.com/x?a=1', href: 'https://docs.google.com/x?a=1' },
      { type: 'text', value: '. Thanks' },
    ]);
    expect(messageParts('(form: www.forms.gle/abc)')).toEqual([
      { type: 'text', value: '(form: ' },
      { type: 'link', value: 'www.forms.gle/abc', href: 'https://www.forms.gle/abc' },
      { type: 'text', value: ')' },
    ]);
    expect(messageParts('https://en.wikipedia.org/wiki/Fair_(event)')[0].value).toBe('https://en.wikipedia.org/wiki/Fair_(event)');
    // Nothing but http(s) is ever a link.
    expect(messageParts('javascript:alert(1) data:text/html,x ftp://x')).toEqual([{ type: 'text', value: 'javascript:alert(1) data:text/html,x ftp://x' }]);
    expect(messageParts('')).toEqual([]);
  });

  it('messageParts: mentions by full or first name, mine marked', () => {
    const parts = messageParts('@Bek Tursunov and @aziza: see www.x.com', [{ name: 'Bek Tursunov', me: false }, { name: 'Aziza Karimova', me: true }]);
    expect(parts).toEqual([
      { type: 'mention', value: '@Bek Tursunov', me: false },
      { type: 'text', value: ' and ' },
      { type: 'mention', value: '@aziza', me: true },
      { type: 'text', value: ': see ' },
      { type: 'link', value: 'www.x.com', href: 'https://www.x.com' },
    ]);
    // "@Bekzod" isn't "@Bek".
    expect(messageParts('@Bekzod hi', [{ name: 'Bek Tursunov' }])).toEqual([{ type: 'text', value: '@Bekzod hi' }]);
  });
});

describe('mentions by given name', () => {
  it('"@Shahnoza" finds "Anvarova Shahnoza", and is highlighted', () => {
    const people = [{ id: 'a', name: 'Anvarova Shahnoza' }, { id: 'b', name: 'Bek Tursunov' }];
    expect(findMentions('thanks @Shahnoza!', people)).toEqual(['a']);
    expect(findMentions('thanks @anvarova', people)).toEqual(['a']);
    expect(messageParts('hi @Shahnoza', [{ name: 'Anvarova Shahnoza', me: true }])[1]).toEqual({ type: 'mention', value: '@Shahnoza', me: true });
  });
  it('a given name two people share is never guessed', () => {
    const people = [{ id: 'a', name: 'Anvarova Shahnoza' }, { id: 'c', name: 'Shahnoza Karimova' }];
    expect(findMentions('@Shahnoza hi', people)).toEqual([]);
  });
});
