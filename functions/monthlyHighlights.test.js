// Unit tests for functions/monthlyHighlights.js (the Telegram post on the 1st). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { sendMonthlyHighlights } = require('./monthlyHighlights');

function fakeDb(collections) {
  const markers = new Set();
  return {
    markers,
    collection(name) {
      return {
        doc: (id) => ({
          async create() {
            if (markers.has(id)) { const e = new Error('6 ALREADY_EXISTS: already exists'); e.code = 6; throw e; }
            markers.add(id);
          },
        }),
        async get() { return { docs: (collections[name] || []).map((d) => ({ id: d.id, data: () => d })) }; },
      };
    },
  };
}

const ON_FIRST = Date.parse('2026-11-01T05:30:00Z'); // 10:30 Tashkent
const data = {
  members: [
    { id: 'a', name: 'Ali', joinDate: '2026-10-05', telegramChatId: 1 },
    { id: 'b', name: 'Bek', joinDate: '2025-01-01', telegramChatId: 2, lang: 'ru' },
    { id: 'c', name: 'Cia', joinDate: '2025-01-01' },
    { id: 'g', name: 'Gone', joinDate: '2025-01-01', status: 'archived', telegramChatId: 3 },
    { id: 'stub', telegramChatId: 4 }, // nameless stub doc: not a member
  ],
};

describe('sendMonthlyHighlights', () => {
  it('posts once on the 1st to active linked members', async () => {
    const db = fakeDb(data);
    const sent = [];
    const send = async (chatId, text) => { sent.push([chatId, text]); return true; };
    expect(await sendMonthlyHighlights({ db, send, now: ON_FIRST, siteUrl: 'https://x' })).toBe(2);
    expect(sent.map(([c]) => c)).toEqual([1, 2]);
    expect(sent[0][1]).toContain('October 2026');
    expect(sent[1][1]).toContain('Итоги SU — Октябрь 2026'); // Bek reads Russian
    expect(db.markers.has('highlights-2026-10')).toBe(true);
    expect(await sendMonthlyHighlights({ db, send, now: ON_FIRST + 3600e3 })).toBe(0); // next hourly run
  });
  it('not before 10:00, not on other days', async () => {
    const send = async () => true;
    expect(await sendMonthlyHighlights({ db: fakeDb(data), send, now: Date.parse('2026-11-01T04:00:00Z') })).toBe(0);
    expect(await sendMonthlyHighlights({ db: fakeDb(data), send, now: Date.parse('2026-11-02T06:00:00Z') })).toBe(0);
  });
  it('a month with nothing to report sends nothing', async () => {
    const send = async () => { throw new Error('should not send'); };
    expect(await sendMonthlyHighlights({ db: fakeDb({ members: [] }), send, now: ON_FIRST })).toBe(0);
  });
});
