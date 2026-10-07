// Field-level save patches for DataContext.saveItem. Pure (no Firebase import)
// so the diffing rules are unit-tested in savePatch.test.js.
//
// Why: saves used to replace the whole document with the object the UI handed
// over. Edit forms build that object from a copy taken when the form OPENED, so
// anything that changed on the server meanwhile was silently reverted — a
// manager's approval undone by the proposer saving a title tweak, a Telegram
// link wiped by an admin saving the member form. A patch writes only what this
// save actually changed, relative to what the editor started from, and leaves
// every other field as the server has it.

/** Deep equality for Firestore-shaped data (primitives, arrays, plain maps, Timestamps). */
export function isSameValue(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return false;
  if (typeof a.isEqual === 'function') {
    try { return a.isEqual(b); } catch { return false; }
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => isSameValue(v, b[i]));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && isSameValue(a[k], b[k]));
  }
  return false;
}

/**
 * What a save of `item` must write, relative to `base` (the version the edit
 * started from).
 *
 *  - `set`: every field whose value differs from `base` (all fields when there
 *    is no base, i.e. a create).
 *  - `remove`: fields to delete. A field is deleted when the caller sets it to
 *    `undefined` explicitly, or — only with `deleteOmitted` — when it was in
 *    `base` but is missing from `item`. Omission means "delete" only relative
 *    to an explicit starting point; against the live state it would wipe fields
 *    the caller simply never saw.
 *
 * @returns {{ set: Object, remove: string[] }}
 */
export function computeSavePatch(base, item, { deleteOmitted = false } = {}) {
  const set = {};
  const remove = [];
  for (const [key, value] of Object.entries(item || {})) {
    if (value === undefined) {
      if (base && base[key] !== undefined) remove.push(key);
      continue;
    }
    if (!base || !isSameValue(value, base[key])) set[key] = value;
  }
  if (deleteOmitted && base) {
    for (const key of Object.keys(base)) {
      if (!Object.prototype.hasOwnProperty.call(item || {}, key) && base[key] !== undefined) remove.push(key);
    }
  }
  return { set, remove };
}

/** Is a patch a no-op? */
export function isEmptyPatch(patch) {
  return Object.keys(patch.set).length === 0 && patch.remove.length === 0;
}

/**
 * The optimistic local copy after a patch: the live item with the patch
 * applied. Fields the save didn't touch keep their live values, so the UI
 * doesn't briefly lose fields someone else just wrote.
 */
export function applyPatch(live, patch) {
  const next = { ...(live || {}), ...patch.set };
  for (const key of patch.remove) delete next[key];
  return next;
}

/**
 * The variadic arguments for Firestore's `updateDoc(ref, ...args)` that apply
 * `patch`: FieldPath/value pairs (FieldPath, not a dotted string, so a key that
 * contains '.' is never misread as a nested path), with deleteField() for each
 * removed key. The SDK functions are passed in to keep this module pure.
 */
export function toUpdateArgs(patch, { FieldPath, deleteField }) {
  const args = [];
  for (const [key, value] of Object.entries(patch.set)) args.push(new FieldPath(key), value);
  for (const key of patch.remove) args.push(new FieldPath(key), deleteField());
  return args;
}

/** Drop keys whose value is `undefined` (used for creates and local storage). */
export function withoutUndefined(item) {
  return Object.fromEntries(Object.entries(item || {}).filter(([, v]) => v !== undefined));
}
