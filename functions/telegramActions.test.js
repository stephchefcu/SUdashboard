// Unit tests for functions/telegramActions.js (Telegram inline buttons). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const {
  parseCallbackData, isRsvpOpen, rsvpButton, joinButton, keyboard, memberDenialReason, decidePress,
  eventAnnouncementText, mayAnnounce,
} = require('./telegramActions.js');

describe('parseCallbackData (untrusted input)', () => {
  it('parses the two actions', () => {
    expect(parseCallbackData('g:event-123')).toEqual({ action: 'rsvp', id: 'event-123' });
    expect(parseCallbackData('j:p_9')).toEqual({ action: 'join', id: 'p_9' });
  });
  it('rejects unknown actions, path tricks and junk', () => {
    for (const bad of ['x:1', 'g:', 'g:../members/x', 'g:a/b', 'j:a b', '', null, 'g:' + 'a'.repeat(61), 'gj:1']) {
      expect(parseCallbackData(bad)).toBeNull();
    }
  });
});

describe('buttons', () => {
  it('fit Telegram\'s 64-byte callback_data limit and carry the id', () => {
    const row = rsvpButton({ id: 'e'.repeat(60) });
    expect(Buffer.byteLength(row[0].callback_data)).toBeLessThanOrEqual(64);
    expect(joinButton({ id: 'p1', title: 'A very long project title that keeps going on' })[0])
      .toEqual({ text: '🙋 Join: A very long project title t…', callback_data: 'j:p1' });
  });
  it('can name the event (digest lists several)', () => {
    expect(rsvpButton({ id: 'e1', title: 'Freshers Fair' }, { withTitle: true })[0].text).toBe('✅ Going: Freshers Fair');
  });
  it('are omitted for items without a safe id', () => {
    expect(rsvpButton({ id: 'a/b' })).toBeNull();
    expect(joinButton({})).toBeNull();
    expect(keyboard([null, null])).toBeUndefined();
    expect(keyboard([rsvpButton({ id: 'e1' })])).toEqual({ inline_keyboard: [[{ text: "✅ I'm going", callback_data: 'g:e1' }]] });
  });
});

describe('isRsvpOpen', () => {
  it('only live events that are not in the past', () => {
    expect(isRsvpOpen({ status: 'upcoming', date: '2026-10-13' }, '2026-10-07')).toBe(true);
    expect(isRsvpOpen({ status: 'upcoming', date: '2026-10-01' }, '2026-10-07')).toBe(false);
    expect(isRsvpOpen({ status: 'proposed', date: '2026-10-13' }, '2026-10-07')).toBe(false);
    expect(isRsvpOpen({ status: 'cancelled', date: '2026-10-13' }, '2026-10-07')).toBe(false);
    expect(isRsvpOpen({ title: 'legacy, no status or date' }, '2026-10-07')).toBe(true);
  });
});

describe('memberDenialReason (same bar as isApproved())', () => {
  const ok = { disabled: false, customClaims: { approved: true } };
  it('allows an active approved member (or admin)', () => {
    expect(memberDenialReason({ status: 'active' }, ok)).toBeNull();
    expect(memberDenialReason({}, { customClaims: { admin: true } })).toBeNull();
  });
  it('refuses unlinked, archived, disabled, unapproved or deleted accounts', () => {
    expect(memberDenialReason(null, ok)).toBe('not-linked');
    expect(memberDenialReason({ status: 'archived' }, ok)).toBe('inactive');
    expect(memberDenialReason({}, { ...ok, disabled: true })).toBe('inactive');
    expect(memberDenialReason({}, { customClaims: {} })).toBe('inactive');
    expect(memberDenialReason({}, null)).toBe('inactive');
  });
});

describe('decidePress', () => {
  const today = '2026-10-07';
  const ev = { id: 'e1', title: 'Freshers Fair', status: 'upcoming', date: '2026-10-13', going: ['org'] };
  it('RSVP toggles the presser only', () => {
    expect(decidePress({ action: 'rsvp', item: ev, memberId: 'mia', todayStr: today }).change).toEqual({ field: 'going', op: 'add' });
    expect(decidePress({ action: 'rsvp', item: { ...ev, going: ['org', 'mia'] }, memberId: 'mia', todayStr: today }).change).toEqual({ field: 'going', op: 'remove' });
  });
  it('RSVP refuses closed or past events', () => {
    expect(decidePress({ action: 'rsvp', item: { ...ev, status: 'archived' }, memberId: 'mia', todayStr: today }).change).toBeNull();
    expect(decidePress({ action: 'rsvp', item: { ...ev, date: '2026-10-01' }, memberId: 'mia', todayStr: today }).change).toBeNull();
  });
  const pj = { id: 'p1', title: 'Charity Run', status: 'todo', assignedMembers: [] };
  it('Join adds the presser to a running project, once', () => {
    expect(decidePress({ action: 'join', item: pj, memberId: 'mia' }).change).toEqual({ field: 'assignedMembers', op: 'add' });
    expect(decidePress({ action: 'join', item: { ...pj, assignedMembers: ['mia'] }, memberId: 'mia' }).change).toBeNull();
  });
  it('Join refuses proposals, finished and archived projects', () => {
    for (const status of ['proposed', 'done', 'archived', 'denied']) {
      expect(decidePress({ action: 'join', item: { ...pj, status }, memberId: 'mia' }).change).toBeNull();
    }
  });
  it('a vanished item or unknown action writes nothing', () => {
    expect(decidePress({ action: 'rsvp', item: null, memberId: 'mia' }).change).toBeNull();
    expect(decidePress({ action: 'nope', item: pj, memberId: 'mia' }).change).toBeNull();
  });
});

describe('eventAnnouncementText', () => {
  it('builds an escaped announcement from the stored event, with a dashboard link', () => {
    const t = eventAnnouncementText({ title: 'Fun & <Games>', date: '2026-10-13', time: '10:00', endTime: '15:00', city: 'Tashkent', branch: 'Main' }, 'https://x.app');
    expect(t).toContain('📅 <b>New event:</b> Fun &amp; &lt;Games&gt;');
    expect(t).toContain('🗓 2026-10-13 · 10:00–15:00');
    expect(t).toContain('📍 Tashkent · Main');
    expect(t).toContain('https://x.app/app/events');
    expect(t).not.toContain('\n\n\n');
  });
  it('omits missing lines', () => {
    const t = eventAnnouncementText({ title: 'T' }, 'https://x.app');
    expect(t).not.toContain('🗓');
    expect(t).not.toContain('📍');
  });
});

describe('mayAnnounce', () => {
  const ev = { organizer: 'org', proposedTo: 'mgr', assignedMembers: ['helper'] };
  it('admins and the event\'s own people may trigger it', () => {
    expect(mayAnnounce(ev, 'anyone', true)).toBe(true);
    for (const uid of ['org', 'mgr', 'helper']) expect(mayAnnounce(ev, uid, false)).toBe(true);
  });
  it('an uninvolved member may not', () => {
    expect(mayAnnounce(ev, 'stranger', false)).toBe(false);
    expect(mayAnnounce(null, 'org', false)).toBe(false);
  });
});
