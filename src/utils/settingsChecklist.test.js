import { describe, it, expect } from 'vitest';
import { settingsChecklist, countByTab } from './settingsChecklist';

const members = [
  { id: 'a', name: 'Aziza', department: 'Executive', telegramChatId: '1' },
  { id: 'b', uid: 'ub', name: 'Bek', department: 'Events', telegramChatId: '2' },
  { id: 'c', name: 'Cia', department: 'events' },
  { id: 'd', name: 'Davron', department: 'Marketing' },
  { id: 'g', name: 'Gulnoza', department: 'Finance', status: 'archived' },
];
const settings = { registration: { cities: ['Tashkent'], branches: ['Main'] }, telegramGroup: { linked: true } };
const keys = (o) => settingsChecklist(o).map((i) => i.key);

describe('settings checklist', () => {
  it('all set: nothing to do', () => {
    const departments = [{ id: 'x', name: 'Executive', headId: 'a' }];
    expect(settingsChecklist({ members, departments, settings, groups: [{ deptId: 'x' }] })).toEqual([]);
  });

  it('empty sign-up lists are warnings', () => {
    expect(keys({ members, departments: [], settings: {} })).toEqual(['no-depts', 'no-cities', 'no-branches', 'su-group']);
    // A legacy top-level list still counts.
    expect(keys({ members, departments: [{ id: 'x', name: 'Executive', headId: 'a' }], settings: { cities: ['T'], branches: ['M'], telegramGroup: { linked: true } } })).toEqual([]);
  });

  it('a department with people and no head; an empty or archived-only one is left alone', () => {
    const departments = [
      { id: 'e', name: 'Events' }, { id: 'f', name: 'Finance' }, { id: 'n', name: 'Nobody' },
    ];
    expect(keys({ members, departments, settings })).toEqual(['head-e']);
  });

  it('a head who left (archived or gone) is a warning', () => {
    const departments = [{ id: 'f', name: 'Finance', headId: 'g' }, { id: 'z', name: 'Z', headId: 'nobody' }];
    const out = settingsChecklist({ members, departments, settings });
    expect(out.map((i) => i.key)).toEqual(['head-left-f', 'head-left-z']);
    expect(out[0].detail).toContain('Gulnoza is no longer a member');
  });

  it('a head without Telegram, then a head with Telegram but no group (once groups have loaded)', () => {
    const departments = [{ id: 'm', name: 'Marketing', headId: 'd' }, { id: 'e', name: 'Events', headId: 'ub' }];
    expect(keys({ members, departments, settings })).toEqual(['head-tg-m']); // groups still loading
    expect(keys({ members, departments, settings, groups: [] })).toEqual(['head-tg-m', 'group-e']);
    expect(keys({ members, departments, settings, groups: [{ deptId: 'e', kind: 'dept' }] })).toEqual(['head-tg-m']);
    // The SU group doesn't count as a department's.
    expect(keys({ members, departments, settings, groups: [{ deptId: 'e', kind: 'su' }] })).toEqual(['head-tg-m', 'group-e']);
  });

  it('warnings come first; counts by tab', () => {
    const out = settingsChecklist({ members, departments: [{ id: 'm', name: 'Marketing', headId: 'd' }, { id: 'e', name: 'Events' }], settings: { registration: settings.registration } });
    expect(out.map((i) => i.tone)).toEqual(['warning', 'info', 'info']);
    expect(out.map((i) => i.key)).toEqual(['head-e', 'head-tg-m', 'su-group']);
    expect(countByTab(out)).toEqual({ organisation: 2, telegram: 1 });
    expect(countByTab([])).toEqual({});
  });
});
