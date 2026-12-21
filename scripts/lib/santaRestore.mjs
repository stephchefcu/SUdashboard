// Pure parts of scripts/santaRestoreDraw.js (unit-tested in santaRestore.test.mjs).

/**
 * The moment to read the draw from: one whole minute before the reshuffle.
 * Point-in-time recovery serves reads older than an hour only at whole minutes,
 * and a minute earlier is safely before the reshuffle's own write.
 */
export function readTimeBefore(atMs) {
  const minute = 60e3;
  return Math.floor(atMs / minute) * minute - minute;
}

/** The newest `santa-reshuffle` time (ms) in audit entries [{ action, atMs }], or null. */
export function lastReshuffle(entries) {
  const times = (entries || []).filter((e) => e && e.action === 'santa-reshuffle' && Number.isFinite(e.atMs)).map((e) => e.atMs);
  return times.length ? Math.max(...times) : null;
}

/**
 * Can the old pairs go back as they are? Only when they cover exactly today's
 * people (nobody joined or left since) and nobody has themselves. Says how many
 * people's person would change — never who.
 */
export function restorePlan(oldPairs, currentPairs, currentIds) {
  const ids = (currentIds || []).map(String);
  const want = new Set(ids);
  const givers = Object.keys(oldPairs || {});
  const missing = ids.filter((id) => !(id in (oldPairs || {})));
  const gone = givers.filter((g) => !want.has(g) || !want.has(String(oldPairs[g])));
  const receivers = givers.map((g) => oldPairs[g]);
  const valid = givers.length > 0 && !missing.length && !gone.length
    && new Set(receivers).size === givers.length && givers.every((g) => oldPairs[g] !== g);
  const changes = valid ? givers.filter((g) => (currentPairs || {})[g] !== oldPairs[g]).length : 0;
  return { valid, people: ids.length, missing: missing.length, gone: gone.length, changes };
}
