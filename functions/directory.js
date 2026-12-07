/**
 * The public `directory` mirror of `members` (name / role / department only),
 * read by the logged-out registration page's manager picker.
 *
 * Kept in step two ways:
 *  - right away: the app calls `memberChanged` after it writes a member doc, and
 *    the callables that change members (approve / archive / restore / delete)
 *    write the entry themselves;
 *  - as a backstop: `syncDirectory` reconciles everything once an hour (it used
 *    to poll every 5 minutes, ~2×N reads 288 times a day).
 *
 * Pure: no Firestore here, so the decisions are unit-tested (directory.test.js).
 */

const isArchivedMember = (m) => ((m && m.status) || "") === "archived";

/** The directory entry for a member doc, or null when they must not be listed (archived / gone). */
function directoryEntry(id, m) {
  if (!m || isArchivedMember(m)) return null;
  return {
    id: String(id),
    name: m.name || "",
    role: m.role || "Member",
    department: m.department || "General",
  };
}

const sameEntry = (a, b) => !!a && !!b
  && a.name === b.name && a.role === b.role && a.department === b.department;

/**
 * What to write for one member: { set: entry } | { delete: true } | null (nothing to do).
 * `member` is the member doc's data (undefined when the doc doesn't exist),
 * `prev` the current directory entry's data (undefined when there is none).
 */
function directoryChange(id, member, prev) {
  const entry = directoryEntry(id, member);
  if (!entry) return prev ? { delete: true } : null;
  return sameEntry(prev, entry) ? null : { set: entry };
}

/**
 * Whole-collection reconcile for the hourly backstop.
 * `members` and `directory` are Maps of id → data. Returns the writes to make.
 */
function planDirectorySync(members, directory) {
  const sets = [];
  const deletes = [];
  for (const [id, m] of members) {
    const change = directoryChange(id, m, directory.get(id));
    if (change && change.set) sets.push(change.set);
    if (change && change.delete) deletes.push(id);
  }
  for (const id of directory.keys()) {
    if (!members.has(id)) deletes.push(id);
  }
  return { sets, deletes };
}

/** The orphaned-account check (one listUsers sweep) runs once a day, in the 04:00 Tashkent run. */
const ORPHAN_CHECK_HOUR = 4;
function isOrphanCheckHour(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Tashkent" }).format(now));
  return hour === ORPHAN_CHECK_HOUR;
}

/** `memberChanged` takes a short list of member ids; anything else is refused. */
const MAX_IDS = 50;
function cleanMemberIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS) return null;
  const clean = [...new Set(ids.map((x) => (typeof x === "string" || typeof x === "number" ? String(x) : "")))];
  if (clean.some((x) => !x || x.length > 128 || x.includes("/"))) return null;
  return clean;
}

module.exports = { directoryEntry, directoryChange, planDirectorySync, isOrphanCheckHour, cleanMemberIds, MAX_IDS };
