// Website usage tracking — how much the dashboard is actually used.
//
// First-party on purpose (no Google Analytics): it knows which member and
// department, isn't blocked by ad blockers, and sets no tracking cookies on
// students. Each member writes at most one small doc per day,
// usage/{uid}_{YYYY-MM-DD} (Tashkent date), via increments every few minutes.
//
// Time counts only while the tab is visible AND someone touched it recently,
// so a tab left open in the background or an unattended laptop adds nothing.
// Everything here is pure (time is passed in) so it can be unit-tested.

export const IDLE_MS = 2 * 60 * 1000;          // no input for 2 min -> not "using" it
export const MAX_TICK_MS = 60 * 1000;          // a sleeping laptop's jump counts at most this
export const SESSION_GAP_MS = 30 * 60 * 1000;  // back after 30 min away -> a new visit
export const FLUSH_MS = 5 * 60 * 1000;         // write the batch this often

// Route -> page key. Keys are a fixed set (they become map keys in the doc), so
// an unknown route is "other", never the raw path.
export const PAGE_LABELS = {
  dashboard: 'Dashboard',
  projects: 'Projects',
  project: 'Project page',
  events: 'Events',
  meetings: 'Meetings',
  calendar: 'Calendar',
  announcements: 'Announcements',
  team: 'Team',
  profile: 'Profiles',
  suggestions: 'Suggestions',
  applications: 'Applications',
  analytics: 'Analytics',
  settings: 'Settings',
  other: 'Other',
};

export const pageKey = (pathname = '') => {
  const parts = String(pathname).split('?')[0].split('/').filter(Boolean);
  if (parts[0] !== 'app') return 'other';
  const [, section, id] = parts;
  if (!section) return 'dashboard';
  if (section === 'projects') return id ? 'project' : 'projects';
  if (section === 'team') return id ? 'profile' : 'team';
  if (section === 'profile') return 'profile';
  return Object.prototype.hasOwnProperty.call(PAGE_LABELS, section) ? section : 'other';
};

// The union works on Tashkent time (UTC+5, no DST) — days and hours are counted
// there, whatever the device's own time zone.
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;
export const tashkentDate = (ms) => new Date(ms + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
export const tashkentHour = (ms) => new Date(ms + TASHKENT_OFFSET_MS).toISOString().slice(11, 13);

const emptyDay = () => ({ seconds: 0, views: 0, sessions: 0, pages: {}, hours: {}, devices: {} });

/**
 * Accumulates usage between flushes. Call:
 *  - view(page, now) on each route change
 *  - interact(now) on input (pointer, key, scroll, touch)
 *  - tick(now, visible) every few seconds
 *  - drain() to take the pending batch ({ [date]: day }) for writing
 */
export function createUsageMeter({ now, page = 'other', device = 'desktop' }) {
  let pending = {};
  let current = page;
  let lastTick = now;
  let lastInteraction = now;
  let lastActive = null; // last moment counted as in-use (for sessions)
  let msCarry = {};      // sub-second remainders per date+page, so short ticks aren't lost

  const day = (date) => (pending[date] ||= emptyDay());
  const startSessionIfNeeded = (t) => {
    if (lastActive == null || t - lastActive >= SESSION_GAP_MS) day(tashkentDate(t)).sessions += 1;
    lastActive = t;
  };

  const addTime = (t, ms) => {
    const date = tashkentDate(t);
    const key = `${date}|${current}`;
    const total = (msCarry[key] || 0) + ms;
    const secs = Math.floor(total / 1000);
    msCarry[key] = total - secs * 1000;
    if (!secs) return;
    const d = day(date);
    d.seconds += secs;
    const p = (d.pages[current] ||= { seconds: 0, views: 0 });
    p.seconds += secs;
    const h = tashkentHour(t);
    d.hours[h] = (d.hours[h] || 0) + secs;
    d.devices[device] = (d.devices[device] || 0) + secs;
  };

  return {
    view(nextPage, t) {
      current = nextPage;
      startSessionIfNeeded(t);
      lastInteraction = t;
      const d = day(tashkentDate(t));
      d.views += 1;
      (d.pages[current] ||= { seconds: 0, views: 0 }).views += 1;
    },
    interact(t) {
      // Coming back to an idle tab starts a new visit if it's been a while.
      if (t - lastInteraction >= SESSION_GAP_MS) startSessionIfNeeded(t);
      lastInteraction = t;
    },
    tick(t, visible) {
      const elapsed = Math.min(Math.max(0, t - lastTick), MAX_TICK_MS);
      lastTick = t;
      if (!visible || t - lastInteraction > IDLE_MS || elapsed === 0) return;
      lastActive = t;
      addTime(t, elapsed);
    },
    drain() {
      const out = pending;
      pending = {};
      return out;
    },
    page() {
      return current;
    },
    hasPending() {
      return Object.values(pending).some((d) => d.seconds || d.views || d.sessions);
    },
  };
}

/**
 * One day's batch as a Firestore merge-write: every number becomes
 * `inc(n)` (pass Firestore's increment) so concurrent tabs/devices add up
 * instead of overwriting each other.
 */
export const toUsageWrite = (uid, date, d, inc) => {
  const pages = {};
  Object.entries(d.pages || {}).forEach(([k, p]) => {
    pages[k] = {};
    if (p.seconds) pages[k].seconds = inc(p.seconds);
    if (p.views) pages[k].views = inc(p.views);
  });
  const hours = {};
  Object.entries(d.hours || {}).forEach(([h, s]) => { if (s) hours[h] = inc(s); });
  const devices = {};
  Object.entries(d.devices || {}).forEach(([k, s]) => { if (s) devices[k] = inc(s); });
  return {
    uid,
    date,
    ...(d.seconds ? { seconds: inc(d.seconds) } : {}),
    ...(d.views ? { views: inc(d.views) } : {}),
    ...(d.sessions ? { sessions: inc(d.sessions) } : {}),
    ...(Object.keys(pages).length ? { pages } : {}),
    ...(Object.keys(hours).length ? { hours } : {}),
    ...(Object.keys(devices).length ? { devices } : {}),
  };
};
