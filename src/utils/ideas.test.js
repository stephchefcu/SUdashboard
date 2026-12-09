import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import { IDEA_STATUSES, ideaStatus, ideaStatusLabel, hasNewAnswer, outcomeRoute } from './ideas';
import { needsYou } from './needsYou';

const require = createRequire(import.meta.url);
const server = require('../../functions/ideas.js');

describe('suggestions: statuses and answers', () => {
  it('the app and the server have the same statuses', () => {
    expect(IDEA_STATUSES.map((s) => s.key)).toEqual(server.STATUSES);
  });
  it('old and missing statuses read as New', () => {
    expect(ideaStatus({ status: 'pending' })).toBe('new');
    expect(ideaStatus({})).toBe('new');
    expect(ideaStatusLabel({ status: 'not-now' })).toBe('Not now');
    expect(server.statusOf({ status: 'pending' })).toBe('new');
  });
  it('a new answer is one after the author last looked', () => {
    const s = { id: 's1', answeredAt: '2026-12-09T10:00:00Z' };
    expect(hasNewAnswer(s, {})).toBe(true);
    expect(hasNewAnswer(s, { s1: Date.parse('2026-12-09T11:00:00Z') })).toBe(false);
    expect(hasNewAnswer({ id: 's2' }, {})).toBe(false);
  });
  it('links what it led to', () => {
    expect(outcomeRoute({ col: 'projects', id: 'p1' })).toBe('/app/projects/p1');
    expect(outcomeRoute({ col: 'events', id: 'e 1' })).toBe('/app/events?open=e%201');
    expect(outcomeRoute(null)).toBeNull();
  });
  it('Needs you: my answered idea until I read it; never someone else’s', () => {
    const user = { id: 'me' };
    const suggestions = [
      { id: 's1', author: 'me', title: 'Plants', status: 'done', answeredAt: '2026-12-09T10:00:00Z' },
      { id: 's2', author: 'other', title: 'Theirs', status: 'done', answeredAt: '2026-12-09T10:00:00Z' },
      { id: 's3', author: 'me', title: 'Waiting' },
    ];
    const keys = (seen) => needsYou({ user, suggestions, ideasSeen: seen }).map((i) => i.key);
    expect(keys({})).toEqual(['idea-s1']);
    expect(keys({ s1: Date.parse('2026-12-09T12:00:00Z') })).toEqual([]);
    expect(needsYou({ user, suggestions })[0]).toMatchObject({ to: '/app/suggestions?open=s1', detail: 'An admin answered · Done' });
  });
});

describe('suggestions: what the server sends', () => {
  it('tells the author once per answer', () => {
    expect(server.needsTelling({ answeredAt: '2026-12-09T10:00:00Z' })).toBe(true);
    expect(server.needsTelling({ answeredAt: '2026-12-09T10:00:00Z', authorToldAt: '2026-12-09T10:00:01Z' })).toBe(false);
    expect(server.needsTelling({ answeredAt: '2026-12-09T11:00:00Z', authorToldAt: '2026-12-09T10:00:01Z' })).toBe(true);
    expect(server.needsTelling({})).toBe(false);
  });
  it('a thank-you once, when done — naming what it led to, never the idea', () => {
    const s = { id: 's1', author: 'm', title: 'Secret idea', message: 'private words', status: 'done', outcome: { col: 'events', id: 'e1', title: 'Freshers Week' } };
    expect(server.thanksDue(s)).toBe(true);
    expect(server.thanksDue({ ...s, thankedAt: 'x' })).toBe(false);
    expect(server.thanksDue({ ...s, status: 'planned' })).toBe(false);
    const k = server.ideaKudos(s, 'boss', 'Aziza', 0);
    expect(k.id).toBe('boss_m_general_idea-s1');
    expect(k.data).toMatchObject({ from: 'boss', to: 'm', kind: 'general', itemId: 'idea-s1', itemTitle: 'Freshers Week' });
    expect(JSON.stringify(k.data)).not.toMatch(/Secret idea|private words/);
    expect(server.ideaKudos({ ...s, outcome: null }, 'boss', 'Aziza', 0).data.itemTitle).toBe('');
  });
  it('the Telegram note is escaped and in the reader’s language', () => {
    const s = { title: '<b>More plants</b>', status: 'done', reply: 'A & B', outcome: { title: 'Green week' } };
    const en = server.answerText(s, 'en', { thanked: true });
    expect(en).toContain('&lt;b&gt;More plants&lt;/b&gt;');
    expect(en).toContain('A &amp; B');
    expect(en).toContain('Green week');
    expect(en).toContain('thank-you on your profile');
    expect(server.answerText(s, 'ru')).toContain('Сделано');
  });
});
