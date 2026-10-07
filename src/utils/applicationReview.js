// Pure helpers for the Applications review screen.

const normEmail = (v) => String(v || '').trim().toLowerCase();
// Compare phones by their last 9 digits: "+998 90 123-45-67", "901234567" and
// "8 (90) 123 45 67" are the same number written differently. Fewer than 7
// digits isn't a usable phone number, so it never matches.
const normPhone = (v) => {
  const digits = String(v || '').replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
};
// Word order and case don't matter ("Doe John" == "john  doe").
const normName = (v) => String(v || '').trim().toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ');

/**
 * Members and other applications that look like the same person as `app`.
 * Email and phone are strong signals; a name match alone is weak (common names)
 * and is reported as such so the reviewer can judge.
 *
 * Excludes `app` itself and the member created FROM it (member id == application
 * id == Auth uid), so an approved application doesn't flag its own profile.
 * Approved applications are skipped too: their person is already a member, so
 * they'd only duplicate the member match.
 *
 * @returns {{kind: 'member'|'application', id: string, name: string, status: string, on: string[]}[]}
 *          strongest first (more matched fields, then email/phone before name-only)
 */
export function findPossibleDuplicates(app, members = [], applications = []) {
  if (!app) return [];
  const email = normEmail(app.email);
  const phone = normPhone(app.phone);
  const name = normName(app.name);

  const matchOn = (other) => {
    const on = [];
    if (email && normEmail(other.email) === email) on.push('email');
    if (phone && normPhone(other.phone) === phone) on.push('phone');
    if (name && normName(other.name) === name) on.push('name');
    return on;
  };

  const out = [];
  for (const m of members) {
    if (!m || m.id === app.id) continue;
    const on = matchOn(m);
    if (on.length) out.push({ kind: 'member', id: m.id, name: m.name || '', status: (m.status || 'active').toLowerCase(), on });
  }
  for (const a of applications) {
    if (!a || a.id === app.id || a.status === 'approved') continue;
    const on = matchOn(a);
    if (on.length) out.push({ kind: 'application', id: a.id, name: a.name || '', status: a.status || 'pending', on });
  }
  const strength = (d) => d.on.length * 2 + (d.on.some((f) => f !== 'name') ? 1 : 0);
  return out.sort((a, b) => strength(b) - strength(a));
}

/** True when every match is on name alone — worth a softer warning. */
export const isNameOnly = (dupes) => dupes.length > 0 && dupes.every((d) => d.on.length === 1 && d.on[0] === 'name');

/**
 * Latest approve/reject decision per application id, from audit-log entries
 * (`member_approved` / `application_rejected`, targetUid = application id).
 * The application doc itself only stores the resulting status.
 *
 * @returns {Map<string, {action: string, actorEmail: ?string, actorUid: ?string, at: number}>}
 */
export function decisionsByApplication(entries = []) {
  const map = new Map();
  for (const e of entries) {
    if (!e?.targetUid || (e.action !== 'member_approved' && e.action !== 'application_rejected')) continue;
    const at = typeof e.at?.toMillis === 'function' ? e.at.toMillis() : new Date(e.at || NaN).getTime();
    if (Number.isNaN(at)) continue;
    const prev = map.get(e.targetUid);
    if (!prev || at > prev.at) {
      map.set(e.targetUid, { action: e.action, actorEmail: e.actorEmail || null, actorUid: e.actorUid || null, at });
    }
  }
  return map;
}

/**
 * "Reports To" options: active members only (an archived member can't approve
 * anything), grouped by department and sorted by name within each group.
 * Groups are alphabetical, with members lacking a department last.
 *
 * @returns {{label: string, members: Object[]}[]}
 */
export function managerOptionGroups(members = []) {
  const NO_DEPT = 'No department';
  const groups = new Map();
  for (const m of members) {
    if (!m?.id || (m.status || '').toLowerCase() === 'archived') continue;
    const label = (m.department || '').trim() || NO_DEPT;
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(m);
  }
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
  return [...groups.entries()]
    .sort(([a], [b]) => (a === NO_DEPT) - (b === NO_DEPT) || a.localeCompare(b))
    .map(([label, list]) => ({ label, members: list.sort(byName) }));
}
