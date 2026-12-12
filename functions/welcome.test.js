import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const w = require('./welcome.js');

// Tashkent wall-clock → ms.
const at = (day, h = 12) => Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00+05:00`);
const member = (extra = {}) => ({
  id: 'n', uid: 'n', name: 'Nodira New', department: 'Events', status: 'active', joinDate: '2026-12-01',
  telegramChatId: '42', telegramLinkedAt: new Date(at('2026-12-02', 18)).toISOString(), ...extra,
});
const S = 'https://s';

describe('who gets the welcome tips, and when', () => {
  it('a new member: tip 1 the day after connecting, 2 on day 3, 3 on day 6 — between 11:00 and 20:00', () => {
    const m = member();
    expect(w.welcomeStepDue({ member: m, state: null, nowMs: at('2026-12-02', 19) })).toBeNull(); // the day they connected
    expect(w.welcomeStepDue({ member: m, state: null, nowMs: at('2026-12-03', 9) })).toBeNull(); // too early in the day
    expect(w.welcomeStepDue({ member: m, state: null, nowMs: at('2026-12-03', 11) })).toBe(1);
    expect(w.welcomeStepDue({ member: m, state: null, nowMs: at('2026-12-03', 20) })).toBeNull(); // evening
    expect(w.welcomeStepDue({ member: m, state: { sent: 1 }, nowMs: at('2026-12-04', 12) })).toBeNull();
    expect(w.welcomeStepDue({ member: m, state: { sent: 1 }, nowMs: at('2026-12-05', 12) })).toBe(2);
    expect(w.welcomeStepDue({ member: m, state: { sent: 2 }, nowMs: at('2026-12-08', 12) })).toBe(3);
    expect(w.welcomeStepDue({ member: m, state: { sent: 3 }, nowMs: at('2026-12-09', 12) })).toBeNull();
  });
  it('an old member who connects now is not "welcomed"', () => {
    expect(w.welcomeStepDue({ member: member({ joinDate: '2025-01-15' }), state: null, nowMs: at('2026-12-03') })).toBeNull();
    expect(w.welcomeStepDue({ member: member({ joinDate: '' }), state: null, nowMs: at('2026-12-03') })).toBeNull();
    expect(w.isNewMember({ joinDate: '2026-11-03' }, at('2026-12-02'))).toBe(true); // 29 days
    expect(w.isNewMember({ joinDate: '2026-10-30' }, at('2026-12-02'))).toBe(false);
  });
  it('stops on "No more tips", when they disconnect, leave, or the tip is two weeks late', () => {
    expect(w.welcomeStepDue({ member: member(), state: { stopped: true }, nowMs: at('2026-12-03') })).toBeNull();
    expect(w.welcomeStepDue({ member: member({ telegramChatId: null }), state: null, nowMs: at('2026-12-03') })).toBeNull();
    expect(w.welcomeStepDue({ member: member({ status: 'archived' }), state: null, nowMs: at('2026-12-03') })).toBeNull();
    expect(w.welcomeStepDue({ member: member(), state: null, nowMs: at('2026-12-17') })).toBe(1);
    expect(w.welcomeStepDue({ member: member(), state: null, nowMs: at('2026-12-18') })).toBeNull();
  });
});

describe('what the tips say', () => {
  const members = [
    member(),
    { id: 'h', name: 'Bek Tursunov', department: 'Events', status: 'active' },
    { id: 'c', name: 'Cia', department: 'Events', status: 'active' },
    { id: 'g', name: 'Gone', department: 'Events', status: 'archived' },
    { id: 'm', name: 'Mira', department: 'Marketing', status: 'active' },
  ];
  const departments = [{ id: 'd1', name: 'Events', headId: 'h' }];
  const projects = [
    { id: 'p1', title: 'Freshers Fair', status: 'in-progress', createdBy: 'h', assignedMembers: ['h', 'c'] },
    { id: 'p2', title: 'Marketing thing', status: 'todo', createdBy: 'm', assignedMembers: ['m'] },
    { id: 'p3', title: 'Already on it', status: 'todo', createdBy: 'h', assignedMembers: ['n'] },
    { id: 'p4', title: 'Finished', status: 'done', createdBy: 'h' },
  ];
  const now = at('2026-12-03');
  it('1: their department, its head, and its open projects to join', () => {
    const { text, markup } = w.welcomeMessage(1, { member: members[0], data: { members, departments, projects }, siteUrl: S, nowMs: now });
    expect(text).toContain('Welcome to the Student Union, Nodira New!');
    expect(text).toContain('Your department: <b>Events</b> · 3 people'); // archived Gone isn't counted
    expect(text).toContain('Your head of department: <b>Bek Tursunov</b>');
    expect(text).toContain('• Freshers Fair');
    expect(text).not.toMatch(/Marketing thing|Already on it|Finished/);
    expect(text).toContain(`${S}/app/departments/Events`);
    const buttons = markup.inline_keyboard.flat().map((b) => b.callback_data);
    expect(buttons).toEqual(['j:p1', 'q:tips']);
  });
  it('1: no department yet, or nothing open', () => {
    expect(w.welcomeMessage(1, { member: member({ department: '' }), data: { members, departments }, siteUrl: S }).text).toContain("aren't in a department yet");
    expect(w.welcomeMessage(1, { member: members[0], data: { members, departments, projects: [] }, siteUrl: S }).text).toContain('no open projects');
  });
  it('2: upcoming live events with I\'m going (not ones they already said yes to)', () => {
    const events = [
      { id: 'e1', title: 'Gala', date: '2026-12-10', time: '18:00', status: 'upcoming' },
      { id: 'e2', title: 'Going already', date: '2026-12-05', status: 'upcoming', going: ['n'] },
      { id: 'e3', title: 'Cancelled', date: '2026-12-06', status: 'cancelled' },
      { id: 'e4', title: 'Past', date: '2026-12-01', status: 'upcoming' },
    ];
    const { text, markup } = w.welcomeMessage(2, { member: members[0], data: { events }, siteUrl: S, nowMs: now });
    expect(text).toContain('Tip 2 of 3');
    expect(text).toContain('Gala');
    expect(text).not.toMatch(/Going already|Cancelled|Past/);
    expect(markup.inline_keyboard.flat().map((b) => b.callback_data)).toEqual(['g:e1', 'q:tips']);
    expect(w.welcomeMessage(2, { member: members[0], data: { events: [] }, siteUrl: S, nowMs: now }).text).toContain('Nothing is on the calendar yet');
  });
  it('3: the commands, and no buttons', () => {
    const { text, markup } = w.welcomeMessage(3, { member: members[0], siteUrl: S });
    expect(text).toContain('Tip 3 of 3');
    expect(text.match(/^\/[a-z]+/gm)).toEqual(['/today', '/idea', '/thanks', '/settings', '/guide']);
    expect(markup).toBeNull();
  });
  it('in the member\'s language', () => {
    expect(w.welcomeMessage(1, { member: members[0], lang: 'uz', data: { members, departments, projects }, siteUrl: S }).text).toContain('xush kelibsiz');
    const ru = w.welcomeMessage(2, { member: members[0], lang: 'ru', data: { events: [] }, siteUrl: S, nowMs: now });
    expect(ru.text).toContain('Совет 2 из 3');
    expect(ru.markup.inline_keyboard[0][0].text).toBe('🔕 Больше без советов');
  });
  it('escapes names', () => {
    expect(w.welcomeMessage(1, { member: member({ name: 'A <b>&' }), data: { members, departments }, siteUrl: S }).text).toContain('A &lt;b&gt;&amp;');
  });
});
