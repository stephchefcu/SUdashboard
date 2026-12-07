// Unit tests for functions/requests.js (ask someone for a meeting / a project). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const r = require('./requests.js');
const tgActions = require('./telegramActions.js');
const bot = require('./telegramBot.js');
const groups = require('./groups.js');

const meetingReq = {
  id: 'rq1', kind: 'meeting', from: 'ali', to: 'bek', title: 'Budget chat', note: 'Ten minutes', location: 'Room 2', status: 'pending',
  slots: [{ date: '2026-12-10', startTime: '15:00', endTime: '15:30' }, { date: '2026-12-11', startTime: '10:00' }, { date: 'soon' }],
};
const projectReq = { id: 'rq2', kind: 'project', from: 'ali', to: 'bek', title: 'Posters', note: 'For the fair', dueDate: '2026-12-20', status: 'pending' };
const bek = { id: 'bek', uid: 'bek', name: 'Bek Tursunov', reportsTo: 'boss' };

describe('buttons (r:…)', () => {
  it('parses a slot, accept and decline; refuses anything else', () => {
    expect(r.parseRequestCallback('r:rq1:1')).toEqual({ action: 'request', id: 'rq1', accept: true, slot: 1 });
    expect(r.parseRequestCallback('r:rq2:a')).toEqual({ action: 'request', id: 'rq2', accept: true, slot: null });
    expect(r.parseRequestCallback('r:rq2:x')).toEqual({ action: 'request', id: 'rq2', accept: false, slot: null });
    ['r:rq1:3', 'r:rq1', 'r::a', 'r:a/b:a', 'q:rq1:a'].forEach((d) => expect(r.parseRequestCallback(d)).toBeNull());
  });
  it("doesn't collide with the other buttons' prefixes", () => {
    expect(tgActions.parseCallbackData('r:rq1:a')).toBeNull();
    expect(bot.parseBotCallback('r:rq1:a')).toBeNull();
    expect(groups.parseGroupCallback('r:rq1:a')).toBeNull();
  });
  it('the request message offers the valid times, decline, and stays under 64 bytes', () => {
    const { text, markup } = r.requestMessage({ ...meetingReq, id: 'x'.repeat(50) }, 'Ali <b>', 'en', 'https://s');
    const data = markup.inline_keyboard.flat().map((b) => b.callback_data);
    expect(data).toEqual([`r:${'x'.repeat(50)}:0`, `r:${'x'.repeat(50)}:1`, `r:${'x'.repeat(50)}:x`]); // 'soon' dropped
    data.forEach((d) => expect(Buffer.byteLength(d)).toBeLessThanOrEqual(64));
    expect(text).toContain('Ali &lt;b&gt;');
    expect(text).toContain('📍 Room 2');
    expect(r.requestMessage(projectReq, 'Ali').markup.inline_keyboard.flat().map((b) => b.callback_data)).toEqual(['r:rq2:a', 'r:rq2:x']);
  });
});

describe('who may decide', () => {
  it('only the person asked, only while pending, only one of the offered times', () => {
    expect(r.decideDenial({ req: meetingReq, actor: bek, accept: true, slot: 0 })).toBeNull();
    expect(r.decideDenial({ req: meetingReq, actor: { id: 'm9', uid: 'bek' }, accept: true, slot: 1 })).toBeNull();
    expect(r.decideDenial({ req: meetingReq, actor: { id: 'ali' }, accept: true, slot: 0 })).toBe('not-yours');
    expect(r.decideDenial({ req: meetingReq, actor: bek, accept: true, slot: 2 })).toBe('no-slot');
    expect(r.decideDenial({ req: meetingReq, actor: bek, accept: true, slot: null })).toBe('no-slot');
    expect(r.decideDenial({ req: meetingReq, actor: bek, accept: false, slot: null })).toBeNull();
    expect(r.decideDenial({ req: { ...meetingReq, status: 'accepted' }, actor: bek, accept: false })).toBe('gone');
    expect(r.decideDenial({ req: null, actor: bek, accept: false })).toBe('gone');
    expect(r.decideDenial({ req: projectReq, actor: bek, accept: true, slot: null })).toBeNull();
  });
});

describe('what an accepted request becomes', () => {
  const args = { newId: 'n1', recipientId: 'bek', recipient: bek, requesterId: 'ali', nowIso: '2026-12-07T10:00:00.000Z' };
  it('with approval on: a proposal in the recipient\'s name, routed to THEIR manager', () => {
    const { col, data } = r.itemFromRequest({ ...args, req: meetingReq, slot: 1, needsApproval: true, recipientIsAdmin: false });
    expect(col).toBe('meetings');
    expect(data).toMatchObject({
      id: 'n1', status: 'proposed', proposedBy: 'bek', proposedTo: 'boss', createdBy: 'bek', organizer: 'bek',
      attendees: ['ali', 'bek'], date: '2026-12-11', startTime: '10:00', endTime: '', location: 'Room 2', section: 'General', requestId: 'rq1', requestedBy: 'ali',
    });
  });
  it('never the requester\'s manager, even if the request named one', () => {
    const { data } = r.itemFromRequest({ ...args, req: { ...projectReq, proposedTo: 'ali' }, needsApproval: true, recipientIsAdmin: false });
    expect(data.proposedTo).toBe('boss');
  });
  it('approval off, or an admin: live straight away, no proposedTo', () => {
    const off = r.itemFromRequest({ ...args, req: projectReq, needsApproval: false, recipientIsAdmin: false }).data;
    expect(off).toMatchObject({ status: 'todo', proposedTo: null, assignedMembers: ['ali', 'bek'], dueDate: '2026-12-20', priority: 'medium', progress: 0 });
    const adm = r.itemFromRequest({ ...args, req: meetingReq, slot: 0, needsApproval: true, recipientIsAdmin: true }).data;
    expect(adm).toMatchObject({ status: 'upcoming', proposedTo: null, endTime: '15:30' });
  });
  it('a bad due date is dropped, not stored', () => {
    expect(r.itemFromRequest({ ...args, req: { ...projectReq, dueDate: 'next week' }, needsApproval: false }).data.dueDate).toBe('');
  });
});

describe('the answer to the requester', () => {
  it('accepted, with the time and whether it still needs approval', () => {
    const s = r.resultMessage({ req: meetingReq, accepted: true, recipientName: 'Bek Tursunov', item: { date: '2026-12-10', startTime: '15:00', status: 'proposed' } });
    expect(s).toContain('Bek');
    expect(s).toContain('15:00');
    expect(s.split('\n').length).toBe(3);
  });
  it('declined, with the note escaped', () => {
    expect(r.resultMessage({ req: projectReq, accepted: false, recipientName: 'Bek', note: '<busy>' })).toContain('&lt;busy&gt;');
  });
});

describe('Telegram pings are limited', () => {
  const now = Date.parse('2026-12-07T10:00:00Z');
  const at = (minAgo) => ({ notifiedAt: new Date(now - minAgo * 60e3).toISOString() });
  it('five in ten minutes is the most', () => {
    expect(r.tooManyPings([at(1), at(2), at(3), at(4)], now)).toBe(false);
    expect(r.tooManyPings([at(1), at(2), at(3), at(4), at(5)], now)).toBe(true);
    expect(r.tooManyPings([at(1), at(2), at(3), at(4), at(11), {}], now)).toBe(false);
  });
});
