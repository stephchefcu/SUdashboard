// Secret Santa — the pure parts (santaDraw.test.js): the draw, keeping it
// valid when people join or leave afterwards, and checking what people type.
// The I/O is in santa.js. Temporary feature: see santa.js for how to remove it.
//
// A draw is { [giverId]: receiverId }: every person gives to exactly one other
// person and receives from exactly one; nobody draws themselves. `randInt(n)`
// returns a uniform integer in [0, n) — crypto.randomInt on the server.

/**
 * A uniformly random draw of `ids`: shuffle (Fisher–Yates), and shuffle again
 * whenever someone would draw themselves. Every valid draw is equally likely
 * (rejection sampling; ~2.7 tries on average). Needs at least 2 people.
 */
function draw(ids, randInt) {
  const list = Array.from(new Set((ids || []).map(String)));
  if (list.length < 2) throw new Error("need-two");
  for (;;) {
    const to = list.slice();
    for (let i = to.length - 1; i > 0; i -= 1) {
      const j = randInt(i + 1);
      [to[i], to[j]] = [to[j], to[i]];
    }
    if (to.every((r, i) => r !== list[i])) {
      return Object.fromEntries(list.map((g, i) => [g, to[i]]));
    }
  }
}

/**
 * Someone joins after the draw: they slot in after a random giver A — A now
 * gives to them, and they give to whoever A had. Only A's person changes.
 */
function addToDraw(pairs, id, randInt) {
  const next = { ...pairs };
  const givers = Object.keys(next);
  if (next[id] || givers.length < 2) return next;
  const a = givers[randInt(givers.length)];
  next[id] = next[a];
  next[a] = id;
  return next;
}

/**
 * Someone leaves after the draw: whoever had them gets their person instead.
 * If those two had each other, that giver would draw themselves, so they swap
 * with a random other giver instead. Fewer than 2 left = no draw.
 */
function removeFromDraw(pairs, id, randInt) {
  const next = { ...pairs };
  if (!(id in next)) return next;
  const theirs = next[id];
  const giver = Object.keys(next).find((g) => next[g] === id);
  delete next[id];
  if (Object.keys(next).length < 2) return {};
  if (giver === theirs) {
    // giver ↔ id were a pair: nobody gives to `giver` now, and `giver` gives to nobody.
    const others = Object.keys(next).filter((g) => g !== giver);
    const h = others[randInt(others.length)];
    next[giver] = next[h];
    next[h] = giver;
  } else {
    next[giver] = theirs;
  }
  return next;
}

/** Is `pairs` a valid draw of exactly `ids`? (Tests and a server-side sanity check.) */
function isValidDraw(pairs, ids) {
  const givers = Object.keys(pairs || {});
  const want = new Set((ids || []).map(String));
  if (givers.length !== want.size || !givers.every((g) => want.has(g))) return false;
  const receivers = givers.map((g) => pairs[g]);
  return new Set(receivers).size === givers.length
    && receivers.every((r) => want.has(r))
    && givers.every((g) => pairs[g] !== g);
}

/* ---------- What people type ---------- */

const LIMITS = { name: 60, likes: 400, dislikes: 400, size: 40, budget: 40, place: 120 };
// Control characters out (newlines kept in the wishlist), spaces tidied.
const clean = (v, max, multiline = false) => {
  let s = typeof v === "string" ? v : "";
  s = multiline ? s.replace(/[^\S\n]+/g, " ").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "") // eslint-disable-line no-control-regex
    : s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " "); // eslint-disable-line no-control-regex
  return s.trim().slice(0, max);
};

/** A participant's entry → { ok: true, entry } or { ok: false, error }. */
function cleanEntry(input) {
  const d = input || {};
  const entry = {
    name: clean(d.name, LIMITS.name),
    likes: clean(d.likes, LIMITS.likes, true),
    dislikes: clean(d.dislikes, LIMITS.dislikes, true),
    size: clean(d.size, LIMITS.size),
  };
  if (!entry.name) return { ok: false, error: "Please write your name." };
  return { ok: true, entry };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The admin's settings → { ok: true, settings } or { ok: false, error }. */
function cleanSettings(input) {
  const d = input || {};
  const date = typeof d.date === "string" ? d.date.trim() : "";
  const time = typeof d.time === "string" ? d.time.trim() : "";
  if (date && !DATE_RE.test(date)) return { ok: false, error: "The date isn't valid." };
  if (time && !TIME_RE.test(time)) return { ok: false, error: "The time isn't valid." };
  return {
    ok: true,
    settings: {
      open: d.open !== false,
      budget: clean(d.budget, LIMITS.budget),
      date,
      time,
      place: clean(d.place, LIMITS.place),
    },
  };
}

/** What a participant sees of someone (never their link). */
const publicEntry = (p) => (p ? { name: p.name || "", likes: p.likes || "", dislikes: p.dislikes || "", size: p.size || "" } : null);

/**
 * A name reduced to compare likely duplicates: case, accents, punctuation and
 * word order ignored ("Anvarova Shahnoza" = "shahnoza  anvarova." = "Shahnóza Anvarova").
 */
function nameKey(name) {
  return String(name || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(" ");
}

/** ids → the ids of others with the same nameKey (only people who have a twin). */
function sameNames(people) {
  const byKey = new Map();
  for (const p of people || []) {
    const k = nameKey(p.name);
    if (!k) continue;
    byKey.set(k, [...(byKey.get(k) || []), p.id]);
  }
  const out = {};
  for (const ids of byKey.values()) {
    if (ids.length < 2) continue;
    for (const id of ids) out[id] = ids.filter((x) => x !== id);
  }
  return out;
}

/**
 * Who runs Secret Santa: one organiser by sign-in email (the owner's choice,
 * 2026-12-21), not every admin. `list` is SANTA_ORGANISERS (comma-separated,
 * the e2e emulator sets it) or the default. An Auth email belongs to one
 * account only, so the email names the account.
 */
const DEFAULT_ORGANISERS = "behruzbotirov04@icloud.com";
function organisers(list) {
  return String(list || DEFAULT_ORGANISERS).split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}
function isOrganiser(email, list) {
  const e = String(email || "").trim().toLowerCase();
  return !!e && organisers(list).includes(e);
}

module.exports = { isOrganiser, organisers, draw, addToDraw, removeFromDraw, isValidDraw, cleanEntry, cleanSettings, publicEntry, nameKey, sameNames, LIMITS };
