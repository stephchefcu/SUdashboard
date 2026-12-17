/**
 * "Your department" phase 2 — a region's health: four signals, each good / weak
 * / bad, and the colour they add up to. Pure, unit-tested (regionHealth.test.js).
 *
 * The numbers come from the bot (the region doc: memberCount, weekly, last7,
 * lastPostDay, headSince / headSeen — functions/regions.js) and from the
 * department's events tagged with the region. The thresholds are the head's
 * (departments.healthRules), DEFAULT_RULES until they change them.
 *
 * Green: no bad signal, at most one weak. Red: two bad, or the group silent
 * too long. Yellow: in between. Not started: no group, or 0 members. A signal
 * the bot can't tell yet (too new, the head not on Telegram) doesn't count
 * either way, and with fewer than two known signals there's no colour yet.
 */

const list = (v) => (Array.isArray(v) ? v : []);
const DAY = 864e5;

export const tashkentDay = (ms = Date.now()) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const dayOf = (v) => (v ? String(v).slice(0, 10) : null);

/** The head's numbers. Every one can be changed in Your department → Settings. */
export const DEFAULT_RULES = {
  growthGood: 5,   // % growth over 4 weeks that counts as good (below 0 is bad)
  lifeDays: 4,     // good group life: posts on this many of the last 7 days…
  lifeShare: 3,    // …and this % of members posted
  headGood: 7,     // the head of region posted within this many days: good
  headBad: 14,     // no post for this many days: bad (in between: weak)
  silentRed: 14,   // the whole group silent this many days: red, whatever else
};
export const RULE_LIMITS = {
  growthGood: [0, 100], lifeDays: [1, 7], lifeShare: [0, 100], headGood: [1, 60], headBad: [2, 90], silentRed: [3, 90],
};
export const TRIAL_DAYS = 28;

/** The department's rules: its own numbers where valid, the defaults elsewhere. */
export function rulesOf(dept) {
  const own = dept?.healthRules || {};
  const out = { ...DEFAULT_RULES };
  for (const [k, [lo, hi]] of Object.entries(RULE_LIMITS)) {
    const n = Number(own[k]);
    if (own[k] != null && own[k] !== '' && Number.isFinite(n)) out[k] = Math.min(hi, Math.max(lo, n));
  }
  if (out.headBad <= out.headGood) out.headBad = out.headGood + 1;
  return out;
}

/**
 * Automatic colours on/off and the trial: off until a lead starts them; for
 * TRIAL_DAYS after that only leads and regional managers see them (everyone
 * else keeps December's), unless a lead opens them early.
 */
export function healthState(dept, now = Date.now()) {
  const h = dept?.health || {};
  const started = Date.parse(h.startedAt || '');
  if (!Number.isFinite(started)) return { started: false, open: false };
  const opened = Date.parse(h.openedAt || '');
  const opensAt = Number.isFinite(opened) ? opened : started + TRIAL_DAYS * DAY;
  return { started: true, startedAt: new Date(started).toISOString(), opensAt: new Date(opensAt).toISOString(), open: now >= opensAt };
}
export const seesHealth = (state, { lead, role }) => !!state?.started && (state.open || !!lead || role === 'manager');

/** Events tagged with the region that were held in the last 30 days (up to today). */
export function eventsHeld(events, regionId, today) {
  const from = addDays(today, -30);
  return list(events).filter((e) => e && e.regionId === regionId && e.date
    && e.date > from && e.date <= today
    && !['cancelled', 'denied', 'proposed', 'pending'].includes(String(e.status || '').toLowerCase()));
}

const sig = (key, label, rating, value) => ({ key, label, rating, value });
const ago = (n) => (n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);

/** The four signals for one region. `rating` is 'good' | 'weak' | 'bad' | null (can't tell yet). */
export function signals(region, { rules = DEFAULT_RULES, events = [], today = tashkentDay() } = {}) {
  const r = region || {};
  const out = [];

  // Growth over 4 weeks, from the bot's weekly counts.
  const weekly = list(r.weekly).filter((w) => w && w.week && Number(w.members) > 0).sort((a, b) => a.week.localeCompare(b.week));
  const target = addDays(today, -28);
  const base = [...weekly].reverse().find((w) => w.week <= target);
  const now = Number(r.memberCount);
  if (!base || !Number.isFinite(now) || r.memberCount == null) {
    out.push(sig('growth', 'Growth, 4 weeks', null, 'Needs 4 weeks of the bot’s counts'));
  } else {
    const pct = Math.round(((now - base.members) / base.members) * 1000) / 10;
    const rating = pct >= rules.growthGood ? 'good' : pct < 0 ? 'bad' : 'weak';
    out.push(sig('growth', 'Growth, 4 weeks', rating, `${pct > 0 ? '+' : ''}${pct}% · ${base.members} → ${now}`));
  }

  // Group life over the last 7 days.
  const w = r.last7;
  if (!w) {
    out.push(sig('life', 'Group life, 7 days', null, 'After the first night with the bot'));
  } else if (!(Number(w.messages) > 0)) {
    out.push(sig('life', 'Group life, 7 days', 'bad', 'No posts in 7 days'));
  } else {
    const members = Math.max(1, Number(r.memberCount) || 0);
    const share = (Number(w.posters) || 0) / members * 100;
    const good = (Number(w.activeDays) || 0) >= rules.lifeDays && share >= rules.lifeShare;
    out.push(sig('life', 'Group life, 7 days', good ? 'good' : 'weak',
      `Posts on ${w.activeDays} of 7 days · ${w.posters} ${w.posters === 1 ? 'person' : 'people'} posted`));
  }

  // Head of region present in the group.
  const hid = r.headId ? String(r.headId) : null;
  const seen = hid && r.headSeen?.headId === hid ? r.headSeen.day : null;
  const since = hid && r.headSince?.headId === hid ? r.headSince.day : null;
  if (!hid) {
    out.push(sig('head', 'Head present', 'bad', 'No head of region'));
  } else if (!r.group) {
    out.push(sig('head', 'Head present', null, 'No group connected'));
  } else if (seen) {
    const n = daysBetween(seen, today);
    out.push(sig('head', 'Head present', n <= rules.headGood ? 'good' : n <= rules.headBad ? 'weak' : 'bad', `Last post ${ago(n)}`));
  } else if (r.headTracked === false) {
    out.push(sig('head', 'Head present', null, 'The head isn’t on Telegram with the SU bot, so it can’t tell'));
  } else if (since) {
    const n = daysBetween(since, today);
    out.push(sig('head', 'Head present', n > rules.headBad ? 'bad' : n > rules.headGood ? 'weak' : null,
      n > rules.headGood ? `No post in ${n} days` : 'Not posted yet'));
  } else {
    out.push(sig('head', 'Head present', null, 'After the first night with the bot'));
  }

  // Work done: events held in the region. Weekly reports join this in phase 3.
  const held = eventsHeld(events, r.id, today);
  out.push(sig('work', 'Work done, 30 days', held.length ? 'good' : 'weak',
    held.length ? `${held.length} ${held.length === 1 ? 'event' : 'events'} held` : 'No event tagged with it'));

  return out;
}

/** Days the whole group has been silent (since its last post, or since it was connected), or null. */
export function silentDays(region, today = tashkentDay()) {
  const r = region || {};
  if (!r.group) return null;
  const last = dayOf(r.lastPostDay) || dayOf(r.group.linkedAt);
  return last ? Math.max(0, daysBetween(last, today)) : null;
}

/** The colour the signals add up to: { key: 'G'|'Y'|'R'|'N'|null, why }. */
export function autoColour(region, sigs, { rules = DEFAULT_RULES, today = tashkentDay() } = {}) {
  const r = region || {};
  if (!r.group || (r.memberCount != null && Number(r.memberCount) === 0)) {
    return { key: 'N', why: r.group ? 'The group has no members' : 'No community group connected' };
  }
  const silent = silentDays(r, today);
  if (silent != null && silent >= rules.silentRed) return { key: 'R', why: `The group has been silent ${silent} days` };
  const known = list(sigs).filter((s) => s.rating);
  const bad = known.filter((s) => s.rating === 'bad');
  const weak = known.filter((s) => s.rating === 'weak');
  if (bad.length >= 2) return { key: 'R', why: `Two bad signals: ${bad.map((s) => s.label.split(',')[0].toLowerCase()).join(' and ')}` };
  if (known.length < 2) return { key: null, why: 'Not enough from the bot yet' };
  if (bad.length === 0 && weak.length <= 1) return { key: 'G', why: weak.length ? 'No bad signals, one weak' : 'Every signal good' };
  return { key: 'Y', why: bad.length ? `One bad signal: ${bad[0].label.split(',')[0].toLowerCase()}` : `${weak.length} weak signals` };
}

/** An override that still applies: { colour, until, at, by } or null. */
export function activeOverride(region, now = Date.now()) {
  const o = region?.override;
  if (!o || !['G', 'Y', 'R'].includes(o.colour)) return null;
  const until = o.until?.toMillis ? o.until.toMillis() : Date.parse(o.until || '');
  return Number.isFinite(until) && until > now ? { ...o, untilMs: until } : null;
}

/** An override lasts to the end of the month (Tashkent): the 1st of next month, 00:00 there. */
export function overrideUntil(now = Date.now()) {
  const [y, m] = tashkentDay(now).split('-').map(Number);
  const next = m === 12 ? [y + 1, 1] : [y, m + 1];
  return new Date(Date.UTC(next[0], next[1] - 1, 1) - 5 * 3600e3);
}

/**
 * Everything the screens need about one region's colour, for one viewer:
 * { key, source: 'override'|'auto'|'december'|'none', auto, signals, override }.
 * `seen` = whether this viewer sees automatic colours (seesHealth).
 */
export function regionHealth(region, { dept, events = [], seen = false, now = Date.now() } = {}) {
  const state = healthState(dept, now);
  const dec = region?.december?.colour;
  const december = ['G', 'Y', 'R', 'N'].includes(dec) ? { key: dec, source: 'december' } : null;
  if (!state.started || !seen) {
    if (december) return december;
    if (!region?.group && !(Number(region?.memberCount) > 0)) return { key: 'N', source: 'none' };
    return null;
  }
  const today = tashkentDay(now);
  const rules = rulesOf(dept);
  const sigs = signals(region, { rules, events, today });
  const auto = autoColour(region, sigs, { rules, today });
  const override = activeOverride(region, now);
  const base = { auto, signals: sigs, override, silent: silentDays(region, today) };
  if (override) return { ...base, key: override.colour, source: 'override' };
  if (auto.key) return { ...base, key: auto.key, source: 'auto' };
  return { ...base, key: null, source: 'auto' };
}

/**
 * Who may set a region's colour by hand and read its notes: its regional
 * manager, the head, deputies and admins — never the head of that region
 * (the rules say the same: canSteerRegion in firestore.rules).
 */
export function canSteer(region, me, lead) {
  const ids = [me?.id, me?.uid].filter(Boolean).map(String);
  if (region?.headId && ids.includes(String(region.headId))) return false;
  return !!lead || (!!region?.managerId && ids.includes(String(region.managerId)));
}
