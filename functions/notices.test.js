import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const n = require('./notices.js');
const i18n = require('./i18n.js');

const NOW = Date.UTC(2026, 10, 14, 7); // Sat 14 Nov 2026, 12:00 Tashkent

describe('cleanChanges (untrusted)', () => {
  it('keeps known fields with short values; drops the rest', () => {
    const out = n.cleanChanges('projects', [
      { field: 'dueDate', from: '2026-11-20', to: '2026-11-25' },
      { field: 'description', from: 'a', to: 'b' }, // not news
      { field: 'title', from: 'Same', to: 'Same' }, // no change
      { field: 'people', added: ['b', '../x', 'c'], removed: [] },
      { field: 'dueDate', from: 'x', to: 'y' }, // duplicate
      null, 'junk',
    ]);
    expect(out).toEqual([
      { field: 'dueDate', from: '2026-11-20', to: '2026-11-25' },
      { field: 'people', added: ['b', 'c'], removed: [] },
    ]);
    expect(n.cleanChanges('suggestions', [{ field: 'title', from: 'a', to: 'b' }])).toEqual([]);
    expect(n.cleanChanges('events', 'nope')).toEqual([]);
  });
});

describe('noticeKind', () => {
  it('names what happened', () => {
    expect(n.noticeKind('events', { status: 'proposed' }, 'created')).toBe('proposal');
    expect(n.noticeKind('events', { status: 'upcoming' }, 'created')).toBe('new');
    expect(n.noticeKind('events', { status: 'upcoming' }, 'published')).toBe('approved');
    expect(n.noticeKind('events', { status: 'cancelled' }, 'updated', [{ field: 'status' }])).toBe('cancelled');
    expect(n.noticeKind('events', { status: 'cancelled' }, 'updated', [{ field: 'title' }])).toBe('changed');
    expect(n.noticeKind('projects', { status: 'done' }, 'updated', [{ field: 'status' }])).toBe('completed');
    expect(n.noticeKind('meetings', {}, 'deleted')).toBe('deleted');
  });
});

describe('buildNotice', () => {
  const ev = { id: 'e1', title: 'Gala <night>', date: '2026-11-16', time: '18:00', endTime: '20:00', city: 'Tashkent', status: 'upcoming' };
  it('a new event: heading, day and place, escaped', () => {
    const { text, kind } = n.buildNotice({ col: 'events', item: ev, action: 'created', nowMs: NOW });
    expect(kind).toBe('new');
    expect(text).toBe('📅 <b>New event:</b> Gala &lt;night&gt;\n🗓 Mon 16 Nov, 18:00–20:00\n📍 Tashkent');
  });
  it('a change says what changed, in the member\'s language', () => {
    const changes = [{ field: 'date', from: '2026-11-16', to: '2026-11-18' }, { field: 'status', from: 'upcoming', to: 'upcoming2' }];
    const { text } = n.buildNotice({ lang: 'ru', col: 'events', item: ev, action: 'updated', changes: changes.slice(0, 1), nowMs: NOW });
    expect(text).toContain('📅 <b>Мероприятие изменено:</b> Gala');
    expect(text).toContain('✏️ <b>Что изменилось</b>\n• Дата: пн, 16 ноября → ср, 18 ноября');
  });
  it('statuses, priorities and people read as words and names', () => {
    const changes = [
      { field: 'status', from: 'todo', to: 'in-progress' },
      { field: 'priority', from: 'low', to: 'urgent' },
      { field: 'people', added: ['b'], removed: ['c'] },
      { field: 'dueDate', from: '', to: '2026-11-20' },
    ];
    const { text } = n.buildNotice({ col: 'projects', item: { id: 'p1', title: 'Fair', status: 'in-progress' }, action: 'updated', changes, names: { b: 'Bek', c: 'Cia' }, nowMs: NOW });
    expect(text).toContain('• Status: To do → In progress');
    expect(text).toContain('• Priority: Low → Urgent');
    expect(text).toContain('• People: +Bek, −Cia');
    expect(text).toContain('• Due date: Fri 20 Nov');
  });
  it('a cancelled event says so in the heading, without repeating the status', () => {
    const { text } = n.buildNotice({ lang: 'uz', col: 'events', item: { ...ev, status: 'cancelled' }, action: 'updated', changes: [{ field: 'status', from: 'upcoming', to: 'cancelled' }], nowMs: NOW });
    expect(text.split('\n')[0]).toBe('📅 <b>Tadbir bekor qilindi:</b> Gala &lt;night&gt;');
    expect(text).not.toContain('Holati');
  });
  it('a proposal waits; a deleted item is named by the title it had', () => {
    expect(n.buildNotice({ col: 'meetings', item: { title: 'Sync', status: 'proposed', date: '2026-11-16' }, action: 'created', nowMs: NOW }).text)
      .toContain('⏳ Waiting for approval');
    expect(n.buildNotice({ col: 'projects', item: null, action: 'deleted', title: 'Old <x>' }).text).toBe('📋 <b>Project deleted:</b> Old &lt;x&gt;');
  });
});

describe('why you got it', () => {
  const p = { status: 'todo', createdBy: 'lead', assignedMembers: ['b', 'c@x.com'], proposedTo: 'boss' };
  it('the most specific reason, by id, uid or email', () => {
    expect(n.whyKey('projects', p, ['lead'])).toBe('why.lead');
    expect(n.whyKey('projects', p, ['b'])).toBe('why.onProject');
    expect(n.whyKey('projects', p, ['c', 'C@x.com'])).toBe('why.onProject');
    expect(n.whyKey('projects', { ...p, status: 'proposed' }, ['boss'])).toBe('why.approver');
    expect(n.whyKey('projects', p, ['z'], { isAdmin: true })).toBe('why.admin');
    expect(n.whyKey('projects', p, ['z'])).toBeNull();
    expect(n.whyKey('events', { organizer: 'o', going: ['g'] }, ['g'])).toBe('why.going');
    expect(n.whyKey('meetings', { attendees: ['a'] }, ['a'])).toBe('why.invited');
    expect(n.whyKey('announcements', {}, ['a'], { broadcast: true })).toBe('why.all');
    expect(n.whyLine('uz', 'why.organiser')).toBe('\n\n<i>ℹ️ Siz tashkilotchisiz</i>');
    expect(n.whyLine('en', null)).toBe('');
    // Placed before the dashboard link, so the link still becomes the Open button.
    expect(n.addWhy('Hi\n\n🔗 <b>Open in dashboard</b>\nhttps://s/app', 'en', 'why.going')).toBe("Hi\n\n<i>ℹ️ You said you're going</i>\n\n🔗 <b>Open in dashboard</b>\nhttps://s/app");
    expect(n.addWhy('Hi', 'en', null)).toBe('Hi');
  });
});

describe('bundling quick edits', () => {
  const head = '📋 <b>Project changed:</b> Fair\n\n✏️ <b>What changed</b>\n';
  it('A → B then B → C reads A → C; other changes are kept', () => {
    const merged = n.mergeNotices(`${head}• Due date: Mon 16 Nov → Wed 18 Nov\n\n<i>ℹ️ x</i>`, `${head}• Due date: Wed 18 Nov → Fri 20 Nov\n• Priority: Low → High\n\n<i>ℹ️ x</i>`);
    expect(merged).toBe(`${head}• Due date: Mon 16 Nov → Fri 20 Nov\n• Priority: Low → High\n\n<i>ℹ️ x</i>`);
  });
  it('changed back = dropped; people lists join', () => {
    expect(n.mergeNotices(`${head}• Name: A → B\n• People: +Bek`, `${head}• Name: B → A\n• People: +Cia`)).toBe(`${head}• People: +Bek, +Cia`);
    expect(n.mergeNotices(`${head}• Name: A → B`, `${head}• Name: B → A`)).toBe('📋 <b>Project changed:</b> Fair');
  });
});

describe('i18n', () => {
  it('every Uzbek and Russian string has the English placeholders', () => {
    expect(i18n.t('xx', 'btn.done')).toBe('✔️ Done'); // unknown language → English
    for (const lang of ['uz', 'ru']) {
      for (const key of ['btn.goingCount', 'cantComeNote', 'minutes', 'k.thankedFor', 'c.poll', 'o.more', 'set.approvedBy']) {
        const en = (i18n.t('en', key, {}).match(/\{\w+\}/g) || []);
        expect(en).toEqual([]); // filled with blanks
        const filled = i18n.t(lang, key, { n: 7, name: 'N', title: 'T', date: 'D', when: 'W', who: 'X', what: 'Y', q: 'Q' });
        expect(filled).not.toMatch(/\{\w+\}/);
      }
    }
  });
  it('dates: day and month in each language, the year only when it isn\'t this year', () => {
    expect(i18n.fmtDate('en', '2026-11-16', NOW)).toBe('Mon 16 Nov');
    expect(i18n.fmtDate('uz', '2026-11-16', NOW)).toBe('Dush, 16-noyabr');
    expect(i18n.fmtDate('ru', '2027-01-02', NOW)).toBe('сб, 2 января 2027');
    expect(i18n.fmtDate('en', 'soon', NOW)).toBe('soon');
    expect(i18n.fmtWhen('en', '2026-11-16', '18:00', '', NOW)).toBe('Mon 16 Nov, 18:00');
  });
});

describe("server-built member notices", () => {
  const { joinNoticeText, suggestionNoticeText } = require("./notices");
  it("escape what members typed", () => {
    expect(joinNoticeText("<i>Ali</i>", "Fair & co")).toBe("🙋 <b>&lt;i&gt;Ali&lt;/i&gt;</b> joined project <b>Fair &amp; co</b>");
    expect(joinNoticeText("", "")).toContain("A member");
    expect(suggestionNoticeText("Idea", "x".repeat(500)).length).toBeLessThan(260);
    expect(suggestionNoticeText("<b>t</b>", "")).toBe("💡 <b>New suggestion:</b> &lt;b&gt;t&lt;/b&gt;");
  });
});
