import { describe, it, expect } from 'vitest';
import {
  hasRegions, toolDepartments, toolsFor, canHaveRegions, canLead, roleIn, unitWords, regionColour, regionMembers, countGap, growth,
  attention, mapLayout, mapToSave, moveTile, resizeMap, matchPerson, planDecemberImport, DECEMBER_2026, deptOf, freePhotoSlot,
} from './regions';

const fa = { id: 'fa', name: 'Foreign Affairs', headId: 'h', deputyIds: ['d'], features: ['regions'] };
const ev = { id: 'ev', name: 'Events', headId: 'e' };
const departments = [ev, fa];

describe('who gets "Your department"', () => {
  it('members of a department with tools; not others', () => {
    expect(toolDepartments({ id: 'm', department: 'Foreign Affairs' }, departments, false).map((d) => d.id)).toEqual(['fa']);
    expect(toolDepartments({ id: 'm', department: 'Events' }, departments, false)).toEqual([]);
    expect(toolDepartments({ id: 'm' }, departments, false)).toEqual([]);
  });
  it('admins get only the departments a tool is made for — regions are Foreign Affairs\' own', () => {
    expect(toolDepartments({ id: 'a' }, departments, true).map((d) => d.id)).toEqual(['fa']);
    const faOff = { id: 'fa', name: ' foreign  AFFAIRS ' };
    expect(toolDepartments({ id: 'a' }, [ev, faOff], true).map((d) => d.id)).toEqual(['fa']);
    expect(canHaveRegions(faOff)).toBe(true);
    expect(canHaveRegions(ev)).toBe(false);
    expect(toolsFor(ev)).toEqual([]);
    // Already on and renamed later: still listed, so it can be used or turned off.
    expect(toolDepartments({ id: 'a' }, [{ ...fa, name: 'International Relations' }], true).map((d) => d.id)).toEqual(['fa']);
  });
  it('leads and roles', () => {
    expect(canLead(fa, { id: 'h' }, false)).toBe(true);
    expect(canLead(fa, { id: 'x', uid: 'd' }, false)).toBe(true);
    expect(canLead(fa, { id: 'm' }, false)).toBe(false);
    expect(canLead(fa, { id: 'm' }, true)).toBe(true);
    const regions = [{ managerId: 'mg', headId: 'rh' }];
    expect(roleIn(fa, regions, { id: 'h' })).toBe('head');
    expect(roleIn(fa, regions, { id: 'mg' })).toBe('manager');
    expect(roleIn(fa, regions, { id: 'rh' })).toBe('regionHead');
    expect(roleIn(fa, regions, { id: 'z' })).toBe('member');
    expect(hasRegions(fa)).toBe(true);
    expect(deptOf({ department: 'Events' }, departments)).toBe(ev);
  });
  it('words for units', () => {
    expect(unitWords(fa)).toMatchObject({ one: 'region', many: 'regions', Many: 'Regions' });
    expect(unitWords({ units: { one: 'club' } })).toMatchObject({ one: 'club', many: 'clubs' });
  });
});

describe('a region today', () => {
  it("December's colour until the automatic ones; not started with no group and nobody", () => {
    expect(regionColour({ december: { colour: 'G' } })).toEqual({ key: 'G', source: 'december' });
    expect(regionColour({})).toEqual({ key: 'N', source: 'none' });
    expect(regionColour({ group: { title: 'x' } })).toBeNull();
  });
  it("members: the bot's count once there is one, else December's", () => {
    expect(regionMembers({ december: { members: 24 } })).toEqual({ count: 24, source: 'december' });
    expect(regionMembers({ memberCount: 31, december: { members: 24 } })).toEqual({ count: 31, source: 'bot' });
    expect(regionMembers({ memberCount: 0, december: { members: 24 } })).toEqual({ count: 0, source: 'bot' });
  });
  it('a big gap between the bot and December is shown, a small one is not', () => {
    expect(countGap({ memberCount: 120, december: { members: 180 } })).toEqual({ bot: 120, december: 180, diff: -60 });
    expect(countGap({ memberCount: 178, december: { members: 180 } })).toBeNull();
    expect(countGap({ december: { members: 180 } })).toBeNull();
  });
  it('growth since the first week, or December', () => {
    expect(growth({ memberCount: 110, december: { members: 100 } })).toMatchObject({ from: 100, to: 110, pct: 10 });
    expect(growth({ memberCount: 90, weekly: [{ week: '2026-12-14', members: 100 }, { week: '2026-12-21', members: 90 }] })).toMatchObject({ pct: -10 });
    expect(growth({ memberCount: 5 })).toBeNull();
  });
  it('attention: red first, then what is missing', () => {
    const list = attention([
      { name: 'B', group: { botAdmin: true }, headId: 'x', managerId: 'y', december: { colour: 'G' } },
      { name: 'A', headId: 'x', managerId: 'y', december: { colour: 'Y' } },
      { name: 'C', group: { botAdmin: false }, managerId: 'y', december: { colour: 'R' } },
    ]);
    expect(list.map((x) => x.region.name)).toEqual(['C', 'A']);
    expect(list[0].why).toEqual(['Red', 'The bot isn’t an admin in the group', 'No head of region']);
    expect(list.map((x) => x.fixes)).toEqual([['head'], ['connect']]);
  });
  it('attention: an overdue or sent-back report can be reminded about; one not due yet is not a problem', () => {
    const ok = { group: { botAdmin: true }, headId: 'x', managerId: 'y', december: { colour: 'G' } };
    const owes = { late: [{ week: '2026-12-14', key: 'missing' }], back: [{ week: '2026-12-14', key: 'changes' }], open: [{ week: '2026-12-21', key: 'open' }] };
    const list = attention(['late', 'back', 'open'].map((id) => ({ ...ok, id, name: id })), undefined, (r) => owes[r.id]);
    expect(list.map((x) => [x.region.id, x.why, x.fixes])).toEqual([
      ['back', ['Report not fixed yet, week of 14 Dec'], ['remind']],
      ['late', ['No report, week of 14 Dec'], ['remind']],
    ]);
  });
});

describe('the map', () => {
  it('lays out Uzbekistan by geography, other units in rows', () => {
    const geo = mapLayout(DECEMBER_2026);
    expect(geo.cols).toBe(9);
    expect(geo.cells.find((c) => c.region.name === 'Andijan')).toMatchObject({ col: 9, row: 2 });
    expect(new Set(geo.cells.map((c) => `${c.col},${c.row}`)).size).toBe(13);
    const clubs = mapLayout([{ name: 'Chess', order: 2 }, { name: 'Art', order: 1 }, { name: 'Film', order: 3 }]);
    expect(clubs.cells[0]).toMatchObject({ col: 1, row: 1 });
    expect(clubs.cells[0].region.name).toBe('Art');
  });
});

describe('the map laid out by the head', () => {
  const rs = [{ id: 'a', name: 'Andijan' }, { id: 'b', name: 'Bukhara' }, { id: 'c', name: 'Chess' }];

  it('puts each region where it was saved; a new or broken one takes the first free cell', () => {
    const m = mapLayout(rs, { cols: 3, rows: 2, at: { a: [3, 2], b: [3, 2], c: [9, 9] } });
    expect(m).toMatchObject({ cols: 3, rows: 2 });
    const at = Object.fromEntries(m.cells.map((x) => [x.region.id, [x.col, x.row]]));
    expect(at).toEqual({ a: [3, 2], b: [1, 1], c: [2, 1] });
  });

  it('grows a row rather than leave anyone off', () => {
    const m = mapLayout(rs, { cols: 3, rows: 1, at: { a: [1, 1], b: [2, 1] } });
    expect(m.rows).toBe(1);
    expect(m.cells.find((x) => x.region.id === 'c')).toMatchObject({ col: 3, row: 1 });
    const full = mapLayout([...rs, { id: 'd', name: 'D' }], { cols: 3, rows: 1, at: {} });
    expect(full.rows).toBe(2);
    expect(full.cells.find((x) => x.region.id === 'd')).toMatchObject({ col: 1, row: 2 });
  });

  it('clamps a stored size and ignores a missing or odd map', () => {
    expect(mapLayout(rs, { cols: 99, rows: 0, at: {} })).toMatchObject({ cols: 12, rows: 1 });
    expect(mapLayout(rs, null).cells).toHaveLength(3);
    expect(mapLayout(rs, { cols: 4 }).cols).not.toBe(4); // no `at` → the automatic map
  });

  it('moves a tile, swapping with one already there, and saves a plain shape', () => {
    let m = mapLayout(rs, { cols: 3, rows: 2, at: { a: [1, 1], b: [2, 1], c: [3, 1] } });
    m = moveTile(m, 'a', 2, 1);
    expect(mapToSave(m)).toEqual({ cols: 3, rows: 2, at: { a: [2, 1], b: [1, 1], c: [3, 1] } });
    m = moveTile(m, 'c', 3, 2);
    expect(mapToSave(m).at.c).toEqual([3, 2]);
    expect(moveTile(m, 'c', 4, 1)).toBe(m); // off the grid
    expect(moveTile(m, 'zz', 1, 1)).toBe(m);
  });

  it('resizes only when no tile would be cut off', () => {
    const m = mapLayout(rs, { cols: 4, rows: 3, at: { a: [1, 1], b: [2, 1], c: [4, 1] } });
    expect(resizeMap(m, 3, 3)).toBe(m);
    expect(resizeMap(m, 4, 1)).toMatchObject({ cols: 4, rows: 1 });
    expect(resizeMap(m, 20, 3).cols).toBe(12);
  });
});

describe("December's import", () => {
  const members = [
    { id: 'm1', name: 'Hamidullo Karimov', department: 'Foreign Affairs' },
    { id: 'm2', name: 'Hamidullo Aliyev', department: 'Events' },
    { id: 'm3', name: "Jo'rabek Toshev", department: 'Foreign Affairs' },
    { id: 'm4', name: 'Sabina Q.', department: 'Events' },
    { id: 'm5', name: 'Amir One' }, { id: 'm6', name: 'Amir Two' },
    { id: 'm7', name: 'Charos Old', status: 'archived' },
  ];
  it('matches one person by a single name, preferring the department; never guesses', () => {
    expect(matchPerson('Hamidullo', members, 'Foreign Affairs').id).toBe('m1');
    expect(matchPerson('Jorabek', members, 'Foreign Affairs').id).toBe('m3');
    expect(matchPerson('Sabina', members, 'Foreign Affairs').id).toBe('m4');
    expect(matchPerson('Amir', members, 'Foreign Affairs')).toBeNull();
    expect(matchPerson('Charos', members, 'Foreign Affairs')).toBeNull();
    expect(matchPerson('—', members, 'Foreign Affairs')).toBeNull();
  });
  it('plans the 13 regions with December kept, skips ones already there, lists who is missing', () => {
    const plan = planDecemberImport({ dept: fa, members, existing: [{ name: 'tashkent' }] });
    expect(plan.regions).toHaveLength(12);
    expect(plan.skipped).toBe(1);
    const andijan = plan.regions.find((r) => r.name === 'Andijan');
    expect(andijan).toMatchObject({ deptId: 'fa', managerId: 'm1', headId: null, december: { members: 180, october: 179, colour: 'R', month: '2026-12' } });
    expect(plan.regions.find((r) => r.name === 'Navoi').headId).toBe('m4');
    expect(plan.unmatched).toContainEqual({ region: 'Andijan', role: 'Head of region', name: 'Muhammadaziz' });
    expect(plan.unmatched.some((u) => u.region === 'Syrdarya' && u.role === 'Head of region')).toBe(false);
    expect(Object.keys(plan.regions[0]).sort()).toEqual(['december', 'deptId', 'headId', 'managerId', 'name', 'order']);
  });
});

describe('photos in a weekly report', () => {
  it('takes the first free id, p1 to p6, and none when full', () => {
    expect(freePhotoSlot([])).toBe('p1');
    expect(freePhotoSlot(undefined)).toBe('p1');
    expect(freePhotoSlot([{ id: 'p1' }, { id: 'p3' }])).toBe('p2');
    expect(freePhotoSlot(['p1', 'p2', 'p3', 'p4', 'p5'])).toBe('p6');
    expect(freePhotoSlot(['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((id) => ({ id })))).toBe(null);
  });
});
