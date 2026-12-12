import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const q = require('./quiet.js');

const now = Date.parse('2026-12-01T10:30:00+05:00');
const ago = (n) => new Date(now + 5 * 3600e3 - n * 864e5).toISOString().slice(0, 10);
const members = [
  { id: 'h', name: 'Head', department: 'Events', status: 'active', joinDate: '2024-01-01' },
  { id: 'a', uid: 'ua', name: 'Active Ann', department: 'Events', status: 'active', joinDate: '2024-01-01' },
  { id: 'q1', name: 'Quiet Qodir', department: 'Events', status: 'active', joinDate: '2024-01-01' },
  { id: 'q2', name: 'Quiet Zara', department: 'Events', status: 'active', joinDate: '2024-01-01' },
  { id: 'old', name: 'Long gone', department: 'Events', status: 'active', joinDate: '2024-01-01' },
  { id: 'never', name: 'No data', department: 'Events', status: 'active', joinDate: '2024-01-01' },
  { id: 'new', name: 'New Nodira', department: 'Events', status: 'active', joinDate: ago(10) },
  { id: 'arch', name: 'Archived', department: 'Events', status: 'archived', joinDate: '2024-01-01' },
  { id: 'mkt', name: 'Marketing Mo', department: 'Marketing', status: 'active', joinDate: '2024-01-01' },
];
const meetings = [
  { date: ago(5), status: 'upcoming', present: ['ua', 'h'] }, // Ann by uid
  { date: ago(50), status: 'completed', present: ['q1', 'new', 'arch', 'mkt', 'h'] },
  { date: ago(10), status: 'cancelled', present: ['q2'] }, // not held: doesn't count
  { date: ago(200), status: 'completed', present: ['old'] }, // before the lookback
];
const events = [{ date: ago(40), status: 'archived', going: ['q2'] }, { date: ago(-3), status: 'upcoming', going: ['q1'] }]; // a future one doesn't count
const tasks = [{ status: 'done', assignedTo: 'q1', doneAt: new Date(now - 45 * 864e5).toISOString() }, { status: 'todo', assignedTo: 'q2', doneAt: null }];

describe("the head's monthly note: who's been quiet", () => {
  const list = q.quietPeople({ department: 'Events', headId: 'h', members, meetings, events, tasks, nowMs: now });
  it('took part before, nothing in 30 days; longest quiet first', () => {
    expect(list.map((x) => [x.member.id, x.last])).toEqual([['q1', ago(45)], ['q2', ago(40)]]);
  });
  it('not the head, the active, the new, the archived, other departments, no-data or long-gone people', () => {
    const ids = list.map((x) => x.member.id);
    ['h', 'a', 'new', 'arch', 'mkt', 'never', 'old'].forEach((id) => expect(ids).not.toContain(id));
  });
  it('the note, in the head\'s language, names and last dates only', () => {
    const text = q.quietNoteText({ department: 'Events', quiet: list, siteUrl: 'https://s', nowMs: now });
    expect(text).toContain("Events: who's been quiet");
    expect(text).toContain('• <b>Quiet Qodir</b>, last');
    expect(text).toContain('https://s/app/departments/Events');
    expect(q.quietNoteText({ department: 'Events', quiet: list, lang: 'ru', siteUrl: 'https://s', nowMs: now })).toContain('кто давно не участвовал');
    expect(q.quietNoteText({ department: 'Events', quiet: [], siteUrl: 'https://s', nowMs: now })).toBeNull();
  });
  it('goes out on the 1st, 10:00–20:00 Tashkent', () => {
    expect(q.headNoteDue(Date.parse('2026-12-01T10:00:00+05:00'))).toBe(true);
    expect(q.headNoteDue(Date.parse('2026-12-01T09:59:00+05:00'))).toBe(false);
    expect(q.headNoteDue(Date.parse('2026-12-02T12:00:00+05:00'))).toBe(false);
  });
});
