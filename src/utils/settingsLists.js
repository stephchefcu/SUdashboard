// Settings' editable lists — cities, campuses, departments, event types — and
// what changing one does to the people and events that use it. Pure, unit-tested
// (settingsLists.test.js); Settings.jsx and the cards do the writes.
//
// Names are compared the way people read them: case and extra spaces don't make
// a new entry ("tashkent " is Tashkent), so a list can't fill with near-copies.

/** Trimmed, inner runs of spaces collapsed. */
export const cleanName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
const key = (s) => cleanName(s).toLocaleLowerCase();

/** The same name, ignoring case and spacing. Two blanks are not the same name. */
export const sameName = (a, b) => key(a) !== '' && key(a) === key(b);

/**
 * Can `name` be added to (or, with `except`, renamed within) `names`?
 * → { ok: true, name } with the cleaned name, or { ok: false, reason, existing }:
 *   'empty'      nothing typed
 *   'duplicate'  already there as `existing` (maybe spelt with other capitals)
 * `except` is the entry being renamed: renaming it to itself in other capitals is fine.
 */
export function checkNewName(names, name, except) {
  const clean = cleanName(name);
  if (!clean) return { ok: false, reason: 'empty' };
  const existing = (names || []).find((n) => sameName(n, clean) && !(except != null && sameName(n, except)));
  if (existing !== undefined) return { ok: false, reason: 'duplicate', existing };
  return { ok: true, name: clean };
}

const isActive = (m) => !!m && (m.status || '') !== 'archived';

/** Active members whose `field` (department / city / branch) is `value`. */
export const membersWith = (members, field, value) =>
  (members || []).filter((m) => isActive(m) && sameName(m[field], value));

/**
 * Everyone — archived included, so a restored member doesn't come back with a
 * name that no longer exists — whose `field` is `from`, now set to `to`
 * ('' = none). For renaming a department, or moving its people before removing it.
 */
export const relabel = (items, field, from, to) => (items || [])
  .filter((x) => x && sameName(x[field], from))
  .map((x) => ({ ...x, [field]: to }));

/** "1 member" / "3 members". */
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A list row's usage line: "3 members", or `none` ("Not used") when nothing uses it. */
export const usageLabel = (n, one, none = 'Not used') => (n > 0 ? plural(n, one) : none);
