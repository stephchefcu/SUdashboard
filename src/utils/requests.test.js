import { describe, it, expect } from 'vitest';
import { canRequest, slotLabel, slotsOf, requestFormErrors, incomingRequests, sentRequests, resultRoute } from './requests';

describe('requests (UI helpers)', () => {
  it('asks only someone else who is still a member', () => {
    expect(canRequest({ id: 'a' }, { id: 'b' })).toBe(true);
    expect(canRequest({ id: 'a' }, { id: 'm1', uid: 'a' })).toBe(false);
    expect(canRequest({ id: 'a' }, { id: 'b', status: 'archived' })).toBe(false);
    expect(canRequest(null, { id: 'b' })).toBe(false);
  });
  it('labels a time, and keeps only the times the server will accept', () => {
    expect(slotLabel({ date: '2026-12-10', startTime: '15:00', endTime: '15:30' })).toBe('Thu 10 Dec · 15:00–15:30');
    expect(slotLabel({ date: '2026-12-10' })).toBe('Thu 10 Dec');
    expect(slotsOf({ slots: [{ date: '2026-12-10' }, { date: 'x' }, {}, { date: '2026-12-11' }] })).toEqual([{ date: '2026-12-10' }]);
  });
  it('checks the form: a title, at least one future time, ends after it starts', () => {
    const today = '2026-12-07';
    expect(requestFormErrors({ kind: 'meeting', title: 'x', slots: [{ date: '2026-12-08', startTime: '10:00' }] }, today)).toBeNull();
    expect(requestFormErrors({ kind: 'meeting', title: ' ', slots: [] }, today)).toEqual({ title: 'Say what it’s about.', slot0: 'Offer at least one time.' });
    expect(requestFormErrors({ kind: 'meeting', title: 'x', slots: [{ date: '2026-12-01' }, { date: '2026-12-09', startTime: '11:00', endTime: '10:00' }] }, today))
      .toEqual({ slot0: 'That day has passed.', slot1: 'It ends before it starts.' });
    expect(requestFormErrors({ kind: 'project', title: 'x', dueDate: '2026-12-01' }, today)).toEqual({ dueDate: 'That day has passed.' });
  });
  it('splits what was sent to me from what I sent', () => {
    const now = Date.parse('2026-12-07T10:00:00Z');
    const list = [
      { id: '1', from: 'b', to: 'a', status: 'pending' },
      { id: '2', from: 'b', to: 'a', status: 'accepted' },
      { id: '3', from: 'a', to: 'b', status: 'pending', createdAt: now },
      { id: '4', from: 'a', to: 'b', status: 'declined', decidedAt: '2026-12-06T10:00:00Z' },
      { id: '5', from: 'a', to: 'b', status: 'accepted', decidedAt: '2026-10-01T10:00:00Z' },
      { id: '6', from: 'a', to: 'b', status: 'cancelled', decidedAt: '2026-12-06T10:00:00Z' },
    ];
    expect(incomingRequests(list, 'a').map((r) => r.id)).toEqual(['1']);
    expect(sentRequests(list, 'a', now).map((r) => r.id)).toEqual(['3', '4']);
  });
  it('links an accepted request to what it became', () => {
    expect(resultRoute({ result: { col: 'projects', id: 'p1' } })).toBe('/app/projects/p1');
    expect(resultRoute({ result: { col: 'meetings', id: 'm1' } })).toBe('/app/meetings?open=m1');
    expect(resultRoute({})).toBeNull();
  });
});
