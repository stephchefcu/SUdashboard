import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const r = require('./regions.js');

const fa = { id: 'fa', name: 'Foreign Affairs', headId: 'h', deputyIds: ['d'], features: ['regions'] };
const events = { id: 'ev', name: 'Events', headId: 'e' };
const departments = [fa, events];

describe('features and leads', () => {
  it('reads departments.features', () => {
    expect(r.hasRegions(fa)).toBe(true);
    expect(r.hasRegions(events)).toBe(false);
    expect(r.featuresOf({ features: ['regions', 3, null] })).toEqual(['regions']);
  });
  it('the head and deputies lead, by doc id or uid; nobody else', () => {
    expect(r.isLead(fa, { id: 'h' })).toBe(true);
    expect(r.isLead(fa, { id: 'x', uid: 'd', department: 'Foreign Affairs' })).toBe(true);
    expect(r.isLead(fa, { id: 'm' })).toBe(false);
    expect(r.isLead(null, { id: 'h' })).toBe(false);
  });
  it('a deputy taken out of the department leads nothing, even if still listed', () => {
    expect(r.isLead(fa, { id: 'x', uid: 'd', department: 'Events' })).toBe(false);
    expect(r.isLead(fa, { id: 'x', uid: 'd' })).toBe(false);
  });
  it('leaving a department undoes their places in it', () => {
    const dept = { ...fa, deputyIds: ['d', 'e'] };
    const regions = [{ id: 'r1', name: 'Andijan', managerId: 'x', headId: 'y' }, { id: 'r2', name: 'Navoi', headId: 'x' }, { id: 'r3', name: 'Nukus', managerId: 'z' }];
    const out = r.leavingDept(dept, regions, { id: 'x', uid: 'd' });
    expect(out.deputyIds).toEqual(['e']);
    expect(out.regions).toEqual([{ id: 'r1', name: 'Andijan', patch: { managerId: null } }, { id: 'r2', name: 'Navoi', patch: { headId: null } }]);
    expect(r.leavingDept(dept, regions, { id: 'q' })).toEqual({ deputyIds: null, regions: [] });
  });
});

describe('moving a member between departments', () => {
  const m = { id: 'm', department: 'Events', status: 'active' };
  it('admins may move anyone anywhere that exists', () => {
    expect(r.moveDenial({ isAdmin: true, caller: { id: 'a' }, departments, target: m, to: 'Foreign Affairs' })).toBeNull();
    expect(r.moveDenial({ isAdmin: true, caller: { id: 'a' }, departments, target: m, to: 'Nope' })).toMatch(/doesn't exist/);
  });
  it('a head brings people into their own department, or takes them out of it', () => {
    expect(r.moveDenial({ isAdmin: false, caller: { id: 'h' }, departments, target: m, to: 'Foreign Affairs' })).toBeNull();
    expect(r.moveDenial({ isAdmin: false, caller: { id: 'h' }, departments, target: { ...m, department: 'Foreign Affairs' }, to: '' })).toBeNull();
  });
  it("a head can't move people elsewhere; a member or deputy can't move anyone", () => {
    expect(r.moveDenial({ isAdmin: false, caller: { id: 'h' }, departments, target: m, to: '' })).toMatch(/Only an admin/);
    expect(r.moveDenial({ isAdmin: false, caller: { id: 'h' }, departments, target: { ...m, department: 'Foreign Affairs' }, to: 'Events' })).toMatch(/Only an admin/);
    expect(r.moveDenial({ isAdmin: false, caller: { id: 'd' }, departments, target: m, to: 'Foreign Affairs' })).toMatch(/Only an admin/);
    expect(r.moveDenial({ isAdmin: false, caller: { id: 'm' }, departments, target: m, to: 'Foreign Affairs' })).toMatch(/Only an admin/);
  });
  it('former members stay where they are', () => {
    expect(r.moveDenial({ isAdmin: true, caller: { id: 'a' }, departments, target: { ...m, status: 'archived' }, to: 'Events' })).toMatch(/left/);
  });
});

describe('connecting a group', () => {
  it('codes look like codes', () => {
    const c = r.newLinkCode();
    expect(r.isLinkCode(c)).toBe(true);
    expect(r.isLinkCode('rg../../x')).toBe(false);
    expect(r.startGroupUrl('su_bot', c)).toBe(`https://t.me/su_bot?startgroup=${c}&admin=invite_users`);
  });
  it('a link works for its maker, before it expires', () => {
    const now = Date.parse('2026-12-16T10:00:00Z');
    const link = { byChat: '42', expiresAt: '2026-12-16T10:20:00Z' };
    expect(r.linkDenial(link, { fromId: 42, now })).toBeNull();
    // With the code, any Telegram account may use it (once, in time); without it, only the lead's own.
    expect(r.linkDenial(link, { fromId: 43, now })).toBeNull();
    expect(r.linkDenial(link, { fromId: 43, now, sameAccount: true })).toBe('wrong-person');
    expect(r.linkDenial(link, { fromId: 42, now, sameAccount: true })).toBeNull();
    expect(r.linkDenial(link, { fromId: 42, now: Date.parse('2026-12-16T10:21:00Z') })).toBe('expired');
    expect(r.linkDenial(null, { fromId: 42, now })).toBe('unknown');
  });
});

describe('counting a group', () => {
  it('a member talking counts; bots, service messages and channel forwards do not', () => {
    expect(r.countMessage({ from: { id: 7 }, text: 'hi' })).toEqual({ messages: 1, joins: 0, leaves: 0, poster: '7' });
    expect(r.countMessage({ from: { id: 7 }, sticker: {} }).messages).toBe(1);
    expect(r.countMessage({ from: { id: 7, is_bot: true }, text: 'x' }).messages).toBe(0);
    expect(r.countMessage({ from: { id: 7 }, pinned_message: {} }).messages).toBe(0);
    expect(r.countMessage({ from: { id: 7 }, is_automatic_forward: true, text: 'x' }).messages).toBe(0);
    expect(r.countMessage({ from: { id: 7 }, sender_chat: { id: -1 }, text: 'x' }).messages).toBe(0);
  });
  it('joins and leaves from service messages, people only', () => {
    expect(r.countMessage({ from: { id: 7 }, new_chat_members: [{ id: 1 }, { id: 2, is_bot: true }] })).toMatchObject({ joins: 1, messages: 0 });
    expect(r.countMessage({ from: { id: 7 }, left_chat_member: { id: 1 } })).toMatchObject({ leaves: 1 });
  });
  it('chat_member updates: in → out is a leave, out → in a join', () => {
    const u = { id: 5 };
    expect(r.memberChange({ old_chat_member: { status: 'left', user: u }, new_chat_member: { status: 'member', user: u } })).toEqual({ joins: 1, leaves: 0 });
    expect(r.memberChange({ old_chat_member: { status: 'member', user: u }, new_chat_member: { status: 'kicked', user: u } })).toEqual({ joins: 0, leaves: 1 });
    expect(r.memberChange({ old_chat_member: { status: 'member', user: u }, new_chat_member: { status: 'administrator', user: u } })).toEqual({ joins: 0, leaves: 0 });
    expect(r.memberChange({ old_chat_member: { status: 'restricted', is_member: false, user: u }, new_chat_member: { status: 'restricted', is_member: true, user: u } })).toEqual({ joins: 1, leaves: 0 });
    expect(r.memberChange({ old_chat_member: { status: 'left', user: { id: 9, is_bot: true } }, new_chat_member: { status: 'member', user: { id: 9, is_bot: true } } })).toEqual({ joins: 0, leaves: 0 });
  });
  it('poster hashes are stable, short and not the id', () => {
    const a = r.posterHash('s', '7');
    expect(a).toHaveLength(16);
    expect(a).toBe(r.posterHash('s', 7));
    expect(a).not.toBe(r.posterHash('t', '7'));
    expect(a).not.toContain('7'.repeat(2));
  });
});

describe('the week', () => {
  const days = [
    { day: '2026-12-08', messages: 9, posters: ['a'], joins: 1, leaves: 0 },  // 8 days before — outside
    { day: '2026-12-10', messages: 3, posters: ['a', 'h'], joins: 2, leaves: 1 },
    { day: '2026-12-12', messages: 0, posters: [], joins: 0, leaves: 1 },
    { day: '2026-12-15', messages: 5, posters: ['a', 'b'], joins: 1, leaves: 0 },
  ];
  it('adds up the last 7 days and counts different posters once', () => {
    expect(r.lastWeek(days, '2026-12-15', 'h')).toEqual({
      messages: 8, posters: 3, activeDays: 2, joins: 3, leaves: 2, headLastPosted: '2026-12-10', from: '2026-12-09', to: '2026-12-15',
    });
  });
  it('no head, or a head who never posted', () => {
    expect(r.lastWeek(days, '2026-12-15', null).headLastPosted).toBeNull();
    expect(r.lastWeek(days, '2026-12-15', 'zz').headLastPosted).toBeNull();
  });
  it('weekly member counts: one per Monday, the newest replaces, capped', () => {
    expect(r.mondayOf('2026-12-16')).toBe('2026-12-14');
    expect(r.mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(r.mondayOf('2026-12-20')).toBe('2026-12-14');
    let w = r.pushWeekly([], '2026-12-15', 90);
    w = r.pushWeekly(w, '2026-12-16', 93);
    expect(w).toEqual([{ week: '2026-12-14', members: 93 }]);
    for (let i = 1; i <= 30; i += 1) w = r.pushWeekly(w, r.addDays('2026-12-16', i * 7), 100 + i);
    expect(w).toHaveLength(r.WEEKS_KEPT);
    expect(w[w.length - 1].members).toBe(130);
  });
});

describe('presence kept from night to night (phase 2)', () => {
  const days = [
    { day: '2026-12-10', messages: 3, posters: ['x', 'H'] },
    { day: '2026-12-12', messages: 0, posters: [] },
    { day: '2026-12-11', messages: 1, posters: ['x'] },
  ];
  it('the last day anyone posted, never going back', () => {
    expect(r.trackPresence({}, days, '2026-12-12', null).lastPostDay).toBe('2026-12-11');
    expect(r.trackPresence({ lastPostDay: '2026-12-01' }, [], '2026-12-12', null).lastPostDay).toBe('2026-12-01');
    expect(r.trackPresence({ lastPostDay: '2026-12-20' }, days, '2026-12-12', null).lastPostDay).toBe('2026-12-20');
  });
  it('the head: since when, and when they last posted', () => {
    const first = r.trackPresence({ headId: 'h1' }, days, '2026-12-12', 'H');
    expect(first.headSince).toEqual({ headId: 'h1', day: '2026-12-12' });
    expect(first.headSeen).toEqual({ headId: 'h1', day: '2026-12-10' });
    expect(first.headTracked).toBe(true);
    // Kept after the 8 days of counts are gone.
    const later = r.trackPresence({ headId: 'h1', ...first }, [], '2026-12-30', 'H');
    expect(later.headSince.day).toBe('2026-12-12');
    expect(later.headSeen.day).toBe('2026-12-10');
  });
  it('a new head starts afresh; no head, nothing', () => {
    const next = r.trackPresence({ headId: 'h2', headSince: { headId: 'h1', day: '2026-11-01' }, headSeen: { headId: 'h1', day: '2026-12-10' } }, [], '2026-12-12', 'H2');
    expect(next.headSince).toEqual({ headId: 'h2', day: '2026-12-12' });
    expect(next.headSeen).toBeNull();
    expect(r.trackPresence({}, days, '2026-12-12', null)).toMatchObject({ headSince: null, headSeen: null, headTracked: false });
  });
});

describe('members by month (phase 4)', () => {
  it('this month\'s end moves; a new month starts from the last end; kept 13 months', async () => {
    const { pushMonthly } = r;
    let m = pushMonthly([], '2026-12-05', 100);
    expect(m).toEqual([{ month: '2026-12', start: 100, end: 100 }]);
    m = pushMonthly(m, '2026-12-31', 130);
    expect(m).toEqual([{ month: '2026-12', start: 100, end: 130 }]);
    m = pushMonthly(m, '2027-01-01', 131);
    expect(m).toEqual([{ month: '2026-12', start: 100, end: 130 }, { month: '2027-01', start: 130, end: 131 }]);
    expect(pushMonthly(m, '2026-11-30', 5)).toEqual(m); // an older day never rewrites history
    let long = [];
    for (let i = 0; i < 20; i += 1) long = pushMonthly(long, `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-02`, i);
    expect(long).toHaveLength(13);
  });
});
