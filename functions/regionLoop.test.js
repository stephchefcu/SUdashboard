// Unit tests for functions/regionLoop.js (Your department: reminders, summaries, alerts, the month's best). Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const L = require('./regionLoop.js');

const at = (iso) => Date.parse(iso); // UTC; Tashkent = +5
const rules = { on: true, dueDay: 5, remindDay: 4, remindHour: 12 };
const site = 'https://su.example';

describe('when', () => {
  it('Tashkent time', () => {
    expect(L.local(at('2026-12-16T19:30:00Z'))).toEqual({ day: '2026-12-17', hour: 0, dow: 4, date: 17 });
  });
  it('the reminder: the department\'s weekday from its hour, daytime only, only once reports are on', () => {
    expect(L.reminderDue(rules, at('2026-12-17T07:00:00Z'))).toBe(true); // Thu 12:00
    expect(L.reminderDue(rules, at('2026-12-17T06:59:00Z'))).toBe(false); // Thu 11:59
    expect(L.reminderDue(rules, at('2026-12-17T16:00:00Z'))).toBe(false); // Thu 21:00
    expect(L.reminderDue(rules, at('2026-12-18T07:00:00Z'))).toBe(false); // Friday
    expect(L.reminderDue({ ...rules, on: false }, at('2026-12-17T07:00:00Z'))).toBe(false);
  });
  it('Monday\'s summaries, daily jobs from 9:00, the best head on the 1st from 10:00', () => {
    expect(L.summaryDue(rules, at('2026-12-21T04:00:00Z'))).toBe(true); // Mon 09:00
    expect(L.summaryDue(rules, at('2026-12-21T03:00:00Z'))).toBe(false); // Mon 08:00
    expect(L.dailyDue(at('2026-12-17T03:59:00Z'))).toBe(false);
    expect(L.bestDue(at('2027-01-01T05:00:00Z'))).toBe(true);
    expect(L.bestDue(at('2027-01-01T04:00:00Z'))).toBe(false);
    expect(L.bestDue(at('2027-01-02T05:00:00Z'))).toBe(false);
  });
  it('an alert once per turn to red', () => {
    expect(L.alertDue(undefined, 'R')).toBe(true);
    expect(L.alertDue('Y', 'R')).toBe(true);
    expect(L.alertDue('R', 'R')).toBe(false);
    expect(L.alertDue('R', 'Y')).toBe(false);
  });
});

describe('what it says', () => {
  const now = at('2026-12-17T07:00:00Z');
  it('the reminder names the due day and opens the report', () => {
    const text = L.reminderText({ region: 'Andijan', regionId: 'r1', week: '2026-12-14', dueDay: 5, siteUrl: site, nowMs: now });
    expect(text).toContain("Andijan: this week's report");
    expect(text).toContain('Fri 18 Dec');
    expect(text).toMatch(/su\.example\/app\/your-department\/r1\?report=2026-12-14$/);
    expect(L.reminderText({ lang: 'ru', region: 'A', regionId: 'r1', week: '2026-12-14', dueDay: 5, changes: true, siteUrl: site, nowMs: now })).toContain('ждёт ваших исправлений');
  });
  it('one region\'s reminder can be about a week already past its due day', () => {
    const base = { region: 'Andijan', regionId: 'r1', week: '2026-12-07', dueDay: 5, late: true, siteUrl: site, nowMs: now };
    expect(L.reminderText(base)).toMatch(/report for the week of .*7 Dec is missing[\s\S]*was due .*11 Dec/);
    expect(L.reminderText({ ...base, changes: true })).toContain('waiting for your changes');
    for (const lang of ['uz', 'ru']) expect(L.reminderText({ ...base, lang })).not.toMatch(/rg\.|\{/);
  });
  it('report in / reviewed; names are escaped', () => {
    expect(L.sentText({ region: 'A&B', regionId: 'r1', week: '2026-12-14', name: '<i>x</i>', siteUrl: site, nowMs: now })).toContain('A&amp;B');
    expect(L.reviewedText({ status: 'approved', region: 'A', regionId: 'r1', week: '2026-12-14', name: 'Jo', siteUrl: site, nowMs: now })).toContain('approved</b> by Jo');
    expect(L.reviewedText({ status: 'changes', region: 'A', regionId: 'r1', week: '2026-12-14', name: 'Jo', note: 'Add photos', siteUrl: site, nowMs: now })).toContain('“Add photos”');
  });
  it('the manager\'s summary and the leads\' overview', () => {
    const s = L.summaryText({ week: '2026-12-14', rows: [{ region: 'Andijan', status: 'approved', colour: 'G' }, { region: 'Navoi', status: 'missing' }], siteUrl: site, nowMs: now });
    expect(s).toContain('• <b>Andijan</b>: report approved · 🟢 green');
    expect(s).toContain('• <b>Navoi</b>: no report');
    expect(L.summaryText({ week: '2026-12-14', rows: [], siteUrl: site })).toBeNull();
    const o = L.overviewText({ dept: 'Foreign Affairs', week: '2026-12-14', sent: 9, n: 12, missing: ['Navoi'], reds: ['Andijan'], siteUrl: site, nowMs: now });
    expect(o).toContain('9 of 12 reports in.');
    expect(o).toContain('No report: Navoi');
    expect(o).toContain('Red: Andijan');
  });
  it('the month\'s best: top three, and a note to the winner', () => {
    const top = [{ name: 'Charos', region: 'Kashkadarya', score: 92 }, { name: 'Asema', region: 'Nukus', score: 80 }];
    const b = L.bestText({ dept: 'Foreign Affairs', month: '2026-12', top, siteUrl: site });
    expect(b).toContain('the best head of region in December 2026');
    expect(b).toContain('🥇 <b>Charos</b> — Kashkadarya, 92 points');
    expect(L.bestText({ dept: 'X', month: '2026-12', top: [], siteUrl: site })).toBeNull();
    expect(L.bestYouText({ lang: 'uz', name: 'Charos', dept: 'FA', month: '2026-12', region: 'Kashkadarya', score: 92, siteUrl: site })).toContain('2026-yil dekabr');
  });
});
