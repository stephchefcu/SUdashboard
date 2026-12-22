/**
 * "Your department" — department tools, starting with regions (Foreign
 * Affairs). Pure helpers, unit-tested in regions.test.js. The server's twin of
 * the role checks is functions/regions.js; the rules (firestore.rules,
 * isDeptMember / isDeptLead) are what actually decide.
 *
 * A member belongs to a department by its name (members.department), which
 * only an admin or the department's head can change (setMemberDepartment).
 */

const list = (v) => (Array.isArray(v) ? v : []);
const norm = (s) => String(s ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[ʻʼ‘’'`]/g, '')
  .toLowerCase().trim();

/** Which tools a department has (departments.features, admin-set). */
export const featuresOf = (dept) => list(dept?.features).filter((f) => typeof f === 'string');
export const hasRegions = (dept) => featuresOf(dept).includes('regions');
export const hasTools = (dept) => featuresOf(dept).length > 0;

/**
 * Which department each tool is made for (by name, accents / case ignored).
 * Regions are Foreign Affairs' own: an admin can switch a tool on only for a
 * department listed here. A tool already on stays on (and can be turned off)
 * even if the department is renamed later.
 */
export const TOOL_DEPARTMENTS = { regions: ['foreign affairs'] };
const deptKey = (dept) => norm(dept?.name).replace(/[^a-z0-9]+/g, ' ').trim();
/** Tools this department may have switched on. */
export const toolsFor = (dept) => Object.keys(TOOL_DEPARTMENTS).filter((t) => TOOL_DEPARTMENTS[t].includes(deptKey(dept)));
export const canHaveRegions = (dept) => hasRegions(dept) || toolsFor(dept).includes('regions');

const idsOf = (m) => [m?.id, m?.uid].filter(Boolean).map(String);
const isActive = (m) => !!m && String(m.status || '').toLowerCase() !== 'archived';

/** The member's own department doc (by name), or null. */
export function deptOf(member, departments) {
  const name = String(member?.department || '').trim();
  if (!name) return null;
  return list(departments).find((d) => d && d.name === name) || null;
}

export const isDeptHead = (dept, m) => !!dept?.headId && idsOf(m).includes(String(dept.headId));
export const isDeputy = (dept, m) => list(dept?.deputyIds).some((d) => idsOf(m).includes(String(d)));
/** Head, deputy or admin: edits regions, names managers and heads of region, changes settings. */
export const canLead = (dept, m, isAdmin) => !!isAdmin || isDeptHead(dept, m) || isDeputy(dept, m);

/**
 * The departments this person can open under "Your department": an admin, every
 * department (those with tools first); anyone else, their own department when
 * it has tools. Empty = no sidebar item.
 */
export function toolDepartments(member, departments, isAdmin) {
  const all = list(departments).filter((d) => d && d.id && d.name);
  if (isAdmin) {
    // Only departments a tool is made for (or that already have one) — not every department.
    return all.filter((d) => hasTools(d) || toolsFor(d).length > 0)
      .sort((a, b) => (hasTools(b) - hasTools(a)) || a.name.localeCompare(b.name));
  }
  const own = deptOf(member, all);
  return own && hasTools(own) ? [own] : [];
}

/** The department's words for its units ("region" / "regions"), set in Settings. */
export function unitWords(dept) {
  const one = String(dept?.units?.one || '').trim() || 'region';
  const many = String(dept?.units?.many || '').trim() || `${one}s`;
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return { one, many, One: cap(one), Many: cap(many) };
}

/** What this member is in the department: head, deputy, manager, regionHead or member. */
export function roleIn(dept, regions, m) {
  if (isDeptHead(dept, m)) return 'head';
  if (isDeputy(dept, m)) return 'deputy';
  const ids = idsOf(m);
  if (list(regions).some((r) => r?.managerId && ids.includes(String(r.managerId)))) return 'manager';
  if (list(regions).some((r) => r?.headId && ids.includes(String(r.headId)))) return 'regionHead';
  return 'member';
}
export const ROLE_LABEL = {
  head: 'Head of department', deputy: 'Deputy', manager: 'Regional manager', regionHead: 'Head of region', member: 'Member',
};

/* ---------- Colours (phase 1: December's, set by hand) ---------- */

export const COLOURS = {
  G: { label: 'Green', tone: 'success' },
  Y: { label: 'Yellow', tone: 'warning' },
  R: { label: 'Red', tone: 'danger' },
  N: { label: 'Not started', tone: 'neutral' },
};

/**
 * A region's colour today. Until the automatic colours (phase 2) it's the one
 * set by hand in December; a region with no group and no members is "not
 * started"; otherwise none yet (null).
 */
export function regionColour(region) {
  const dec = region?.december?.colour;
  if (COLOURS[dec]) return { key: dec, source: 'december' };
  if (!region?.group && !(Number(region?.memberCount) > 0)) return { key: 'N', source: 'none' };
  return null;
}

/** Members now: the bot's count once it has one, else December's. */
export function regionMembers(region) {
  if (Number.isFinite(Number(region?.memberCount)) && region?.memberCount != null) return { count: Number(region.memberCount), source: 'bot' };
  if (region?.december && Number.isFinite(Number(region.december.members))) return { count: Number(region.december.members), source: 'december' };
  return { count: 0, source: null };
}

/**
 * The bot's count and December's differ a lot (the December number may have
 * been counted another way): show both, so the gap isn't read as growth or loss.
 */
export function countGap(region) {
  const bot = region?.memberCount;
  const dec = region?.december?.members;
  if (bot == null || dec == null) return null;
  const diff = Number(bot) - Number(dec);
  return Math.abs(diff) > Math.max(5, Number(dec) * 0.2) ? { bot: Number(bot), december: Number(dec), diff } : null;
}

/** Change since the first weekly count (or December's), for the region page. */
export function growth(region) {
  const weekly = list(region?.weekly);
  const now = regionMembers(region).count;
  const base = weekly.length > 1 ? weekly[0] : (region?.december?.members != null ? { week: 'December', members: region.december.members } : null);
  if (!base || !Number(base.members)) return null;
  const pct = Math.round(((now - Number(base.members)) / Number(base.members)) * 100);
  return { from: Number(base.members), to: now, since: base.week, pct };
}

/**
 * What needs a lead's attention, most urgent first: { region, why, red, fixes }.
 * `fixes` are the buttons that answer the `why`: head | connect | manager | remind.
 * `owes(region)` = the weeks its report is overdue or sent back (reportTodos).
 */
export function attention(regions, colourOf = regionColour, owes = () => []) {
  const out = [];
  for (const r of list(regions)) {
    const c = colourOf(r);
    const why = [];
    const fixes = [];
    // Phase 2: what made it red or yellow (bad signals, a silent group).
    if (c?.source === 'auto' && c.silent != null && c.auto?.key === 'R' && /silent/.test(c.auto.why)) why.push(c.auto.why);
    list(c?.signals).filter((s) => s.rating === 'bad' && !(s.key === 'head' && !r.headId)).forEach((s) => why.push(`${s.label.split(',')[0]}: ${s.value}`));
    if (r.group?.lost) why.push('The bot was removed from the group');
    else if (!r.group) why.push('No community group connected');
    else if (r.group.botAdmin === false) why.push('The bot isn’t an admin in the group');
    if (!r.headId) why.push('No head of region');
    if (!r.managerId) why.push('No regional manager');
    const late = r.headId ? list(owes(r)).filter((t) => t.key === 'missing' || t.key === 'changes') : [];
    late.forEach((t) => why.push(`${t.key === 'missing' ? 'No report' : 'Report not fixed yet'}, ${weekLabel(t.week).replace('Week', 'week')}`));
    if (!r.headId) fixes.push('head');
    if (!r.group || r.group.lost) fixes.push('connect');
    if (!r.managerId) fixes.push('manager');
    if (late.length) fixes.push('remind');
    if (c?.key === 'R') why.unshift(c.source === 'override' ? 'Red (set by hand)' : 'Red');
    if (why.length) out.push({ region: r, why, red: c?.key === 'R', fixes });
  }
  return out.sort((a, b) => (b.red - a.red) || (b.why.length - a.why.length) || String(a.region.name).localeCompare(String(b.region.name)));
}

/** An attention() item's reasons, without the colour the badge already shows. */
export const whyText = (item) => (item ? item.why.filter((w) => !/^Red/.test(w)) : []);

/* ---------- The map ---------- */

// Uzbekistan's regions, roughly west to east, on an 9 × 4 grid. Regions with
// other names (another department's units) are laid out in rows instead.
const UZ = {
  nukus: [1, 2], karakalpakstan: [1, 2], khorezm: [2, 3], navoi: [3, 2], bukhara: [3, 3],
  samarqand: [4, 3], samarkand: [4, 3], kashkadarya: [4, 4], qashqadaryo: [4, 4], jizzakh: [5, 2],
  surkhandarya: [5, 4], tashkent: [6, 1], syrdarya: [6, 2], namangan: [8, 2], fergana: [8, 3], andijan: [9, 2],
};

/** Grid cells for the map: { region, col, row }, cols/rows for the grid. */
function autoLayout(regions) {
  const rs = list(regions);
  const placed = rs.map((r) => ({ region: r, at: UZ[norm(r.name).split(/\s+/)[0]] }));
  const geo = placed.filter((p) => p.at).length >= Math.max(1, Math.ceil(rs.length * 0.6));
  if (geo) {
    const used = new Set();
    const cells = [];
    const rest = [];
    for (const p of placed) {
      const key = p.at && p.at.join(',');
      if (p.at && !used.has(key)) { used.add(key); cells.push({ region: p.region, col: p.at[0], row: p.at[1] }); } else rest.push(p.region);
    }
    rest.forEach((r, i) => cells.push({ region: r, col: (i % 9) + 1, row: 5 + Math.floor(i / 9) }));
    return { cells, cols: 9, rows: Math.max(4, ...cells.map((c) => c.row)) };
  }
  const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(rs.length))));
  const sorted = [...rs].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.name).localeCompare(String(b.name)));
  return { cells: sorted.map((r, i) => ({ region: r, col: (i % cols) + 1, row: Math.floor(i / cols) + 1 })), cols, rows: Math.ceil(sorted.length / cols) || 1 };
}

/** How far the head can stretch the map (the rules hold the same numbers). */
export const MAP_LIMITS = { cols: [3, 12], rows: [1, 12] };
const clampInt = (n, [lo, hi], dflt) => (Number.isInteger(n) ? Math.min(hi, Math.max(lo, n)) : dflt);

/**
 * The map's cells. Without `custom` (a department's `regionMap`) Uzbekistan is
 * laid out by geography, other units in rows. With it, each region sits where
 * the head put it; a region added since (or a broken spot) takes the first free
 * cell, and the map grows a row if it's full — nobody is ever left off.
 */
export function mapLayout(regions, custom) {
  if (!custom || typeof custom !== 'object' || !custom.at || typeof custom.at !== 'object') return autoLayout(regions);
  const cols = clampInt(custom.cols, MAP_LIMITS.cols, 9);
  let rows = clampInt(custom.rows, MAP_LIMITS.rows, 4);
  const used = new Set();
  const cells = [];
  const rest = [];
  for (const r of list(regions)) {
    const at = custom.at[r.id];
    const ok = Array.isArray(at) && Number.isInteger(at[0]) && Number.isInteger(at[1])
      && at[0] >= 1 && at[0] <= cols && at[1] >= 1 && at[1] <= rows && !used.has(`${at[0]},${at[1]}`);
    if (ok) { used.add(`${at[0]},${at[1]}`); cells.push({ region: r, col: at[0], row: at[1] }); } else rest.push(r);
  }
  for (const r of rest) {
    let spot = null;
    for (let row = 1; !spot; row += 1) {
      for (let col = 1; col <= cols && !spot; col += 1) if (!used.has(`${col},${row}`)) spot = [col, row];
    }
    used.add(spot.join(','));
    cells.push({ region: r, col: spot[0], row: spot[1] });
    rows = Math.max(rows, spot[1]);
  }
  return { cells, cols, rows };
}

/** What a department stores for a laid-out map: `{ cols, rows, at: { regionId: [col, row] } }`. */
export function mapToSave({ cells, cols, rows }) {
  return { cols, rows, at: Object.fromEntries(cells.map((c) => [c.region.id, [c.col, c.row]])) };
}

/**
 * Moves a region's tile to a cell; a tile already there swaps places with it.
 * Returns a new layout (or the same one when nothing changes).
 */
export function moveTile(layout, regionId, col, row) {
  const from = layout.cells.find((c) => c.region.id === regionId);
  if (!from || col < 1 || row < 1 || col > layout.cols || row > layout.rows || (from.col === col && from.row === row)) return layout;
  const cells = layout.cells.map((c) => {
    if (c.region.id === regionId) return { ...c, col, row };
    if (c.col === col && c.row === row) return { ...c, col: from.col, row: from.row };
    return c;
  });
  return { ...layout, cells };
}

/** Resizes the editor's grid; refuses (returns the same layout) to cut off a tile. */
export function resizeMap(layout, cols, rows) {
  const c = Math.min(MAP_LIMITS.cols[1], Math.max(MAP_LIMITS.cols[0], cols));
  const r = Math.min(MAP_LIMITS.rows[1], Math.max(MAP_LIMITS.rows[0], rows));
  if (layout.cells.some((x) => x.col > c || x.row > r)) return layout;
  return c === layout.cols && r === layout.rows ? layout : { ...layout, cols: c, rows: r };
}

/* ---------- December's Health Map (imported once) ---------- */

/** "SU Regional Health Map – December 2026", as the Foreign Affairs team made it by hand. */
export const DECEMBER_2026 = [
  { name: 'Tashkent', members: 3, october: null, colour: 'R', manager: 'Hamidullo', head: 'Javokhir' },
  { name: 'Nukus', members: 24, october: null, colour: 'Y', manager: "Jo'rabek", head: 'Asema' },
  { name: 'Navoi', members: 25, october: 27, colour: 'R', manager: 'Muhammadrizo', head: 'Sabina' },
  { name: 'Jizzakh', members: 23, october: 14, colour: 'R', manager: 'Abdulaziz', head: 'Saidakbar' },
  { name: 'Syrdarya', members: 12, october: null, colour: 'R', manager: 'Abdulaziz', head: null },
  { name: 'Namangan', members: 20, october: null, colour: 'Y', manager: 'Hamidullo', head: 'Javokhirxon' },
  { name: 'Andijan', members: 180, october: 179, colour: 'R', manager: 'Hamidullo', head: 'Muhammadaziz' },
  { name: 'Khorezm', members: 0, october: null, colour: 'N', manager: 'Muhammadrizo', head: null },
  { name: 'Bukhara', members: 22, october: null, colour: 'Y', manager: 'Muhammadrizo', head: 'Amir' },
  { name: 'Samarqand', members: 383, october: 215, colour: 'G', manager: 'Abdulaziz', head: 'Muhammadsodiq' },
  { name: 'Fergana', members: 20, october: null, colour: 'Y', manager: 'Hamidullo', head: 'Hidoyat' },
  { name: 'Kashkadarya', members: 93, october: 32, colour: 'G', manager: "Jo'rabek", head: 'Charos' },
  { name: 'Surkhandarya', members: 42, october: null, colour: 'Y', manager: "Jo'rabek", head: 'Muhammadqodir' },
];

/**
 * Find a member by the one name December's map gives ("Hamidullo"): an active
 * member with that exact word in their name, preferring the department's own
 * people. Only a single match counts — a guess would name the wrong person.
 */
export function matchPerson(word, members, deptName) {
  const w = norm(word);
  if (!w || w === '—') return null;
  const hits = list(members).filter((m) => isActive(m) && norm(m.name).split(/[\s.-]+/).includes(w));
  const own = hits.filter((m) => m.department === deptName);
  const pick = own.length ? own : hits;
  return pick.length === 1 ? pick[0] : null;
}

/**
 * Plan the December import for a department: the regions to create (skipping
 * names it already has) and the people we couldn't match, for the head to pick.
 */
export function planDecemberImport({ dept, members, existing, rows = DECEMBER_2026 }) {
  const have = new Set(list(existing).map((r) => norm(r?.name)));
  const regions = [];
  const unmatched = [];
  rows.forEach((row, i) => {
    if (have.has(norm(row.name))) return;
    const mgr = matchPerson(row.manager, members, dept?.name);
    const head = matchPerson(row.head, members, dept?.name);
    if (row.manager && !mgr) unmatched.push({ region: row.name, role: 'Regional manager', name: row.manager });
    if (row.head && !head) unmatched.push({ region: row.name, role: 'Head of region', name: row.head });
    regions.push({
      deptId: dept.id,
      name: row.name,
      order: i + 1,
      managerId: mgr ? String(mgr.id) : null,
      headId: head ? String(head.id) : null,
      december: {
        members: row.members, october: row.october ?? null, colour: row.colour,
        manager: row.manager || null, head: row.head || null, month: '2026-12',
      },
    });
  });
  return { regions, unmatched, skipped: rows.length - regions.length };
}

/** "Week of 14 Dec" — a weekly report's week (its Monday). */
export const weekLabel = (week) => {
  const d = new Date(`${week}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(week) : `Week of ${d.getUTCDate()} ${d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`;
};
/** This member is the region's head of region (the one who writes its weekly reports). */
export const isRegionHead = (region, m) => !!region?.headId && idsOf(m).includes(String(region.headId));

/** Projects / events of a region: the ones that name it (regionId). */
export const itemsOfRegion = (items, regionId) => list(items).filter((x) => x && x.regionId === regionId);

/* ---------- Photos in a weekly report (since 2026-12-19) ---------- */

/** Most photos one report holds — the rules allow ids p1…p6 only. */
export const REPORT_PHOTOS_MAX = 6;

/** The first free photo id (p1…p6) given the photos already there, or null when full. */
export function freePhotoSlot(taken) {
  const used = new Set(list(taken).map((p) => String(p?.id ?? p)));
  for (let i = 1; i <= REPORT_PHOTOS_MAX; i += 1) if (!used.has(`p${i}`)) return `p${i}`;
  return null;
}
