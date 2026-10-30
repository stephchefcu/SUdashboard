// Summarises usage/{uid}_{date} docs (see usage.js) for Analytics → Website
// usage. Pure: docs, members and the date range are passed in.

import { PAGE_LABELS } from './usage';

const DAY_MS = 864e5;

/** The `days` Tashkent dates ending at `today` (YYYY-MM-DD), oldest first. */
export const dateRange = (today, days) => {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10));
};

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * @param {Object[]} docs     usage docs ({ uid, date, seconds, views, sessions, pages, hours, devices })
 * @param {Object[]} members  member docs (archived ones are excluded — a former member is invisible)
 * @param {{ today: string, days: number }} range
 */
export function summarizeUsage(docs = [], members = [], { today, days }) {
  const dates = dateRange(today, days);
  const inRange = new Set(dates);
  const live = new Map(
    members.filter((m) => m && m.id && (m.status || '') !== 'archived').map((m) => [m.id, m]),
  );
  const rows = docs.filter((d) => d && live.has(d.uid) && inRange.has(d.date) && (num(d.seconds) > 0 || num(d.views) > 0));

  const byDate = new Map(dates.map((d) => [d, { date: d, members: 0, seconds: 0 }]));
  const pages = new Map();
  const hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, seconds: 0 }));
  const devices = { mobile: 0, desktop: 0 };
  const perMember = new Map();
  let seconds = 0;
  let sessions = 0;
  let views = 0;

  rows.forEach((d) => {
    const s = num(d.seconds);
    seconds += s;
    sessions += num(d.sessions);
    views += num(d.views);
    const day = byDate.get(d.date);
    day.members += 1;
    day.seconds += s;
    Object.entries(d.pages || {}).forEach(([k, p]) => {
      const key = Object.prototype.hasOwnProperty.call(PAGE_LABELS, k) ? k : 'other';
      const agg = pages.get(key) || { key, label: PAGE_LABELS[key], seconds: 0, views: 0 };
      agg.seconds += num(p?.seconds);
      agg.views += num(p?.views);
      pages.set(key, agg);
    });
    Object.entries(d.hours || {}).forEach(([h, v]) => {
      const i = Number(h);
      if (i >= 0 && i < 24) hours[i].seconds += num(v);
    });
    devices.mobile += num(d.devices?.mobile);
    devices.desktop += num(d.devices?.desktop);
    const m = perMember.get(d.uid) || { uid: d.uid, seconds: 0, days: 0, lastDate: '' };
    m.seconds += s;
    m.days += 1;
    if (d.date > m.lastDate) m.lastDate = d.date;
    perMember.set(d.uid, m);
  });

  const memberDays = rows.length;
  const activeIn = (n) => {
    const from = dates[Math.max(0, dates.length - n)];
    return new Set(rows.filter((d) => d.date >= from).map((d) => d.uid)).size;
  };

  const deptOf = (uid) => live.get(uid)?.department || 'No department';
  const departments = new Map();
  live.forEach((m) => {
    const name = m.department || 'No department';
    const agg = departments.get(name) || { name, members: 0, active: 0, seconds: 0 };
    agg.members += 1;
    departments.set(name, agg);
  });
  perMember.forEach((m) => {
    const agg = departments.get(deptOf(m.uid));
    agg.active += 1;
    agg.seconds += m.seconds;
  });

  return {
    totals: {
      members: live.size,
      activeToday: byDate.get(today)?.members || 0,
      active7: activeIn(7),
      activeRange: perMember.size,
      seconds,
      sessions,
      views,
      // Time on an average day someone used it (not diluted by days they didn't).
      avgSecondsPerActiveDay: memberDays ? Math.round(seconds / memberDays) : 0,
      avgSessionSeconds: sessions ? Math.round(seconds / sessions) : 0,
    },
    daily: dates.map((d) => byDate.get(d)),
    pages: [...pages.values()].filter((p) => p.seconds || p.views).sort((a, b) => b.seconds - a.seconds || b.views - a.views),
    hours,
    devices,
    departments: [...departments.values()].sort((a, b) => b.seconds - a.seconds || b.active - a.active || a.name.localeCompare(b.name)),
    topMembers: [...perMember.values()]
      .filter((m) => m.seconds > 0)
      .map((m) => ({ ...m, name: live.get(m.uid)?.name || 'Member', department: deptOf(m.uid) }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 10),
  };
}

/** 3725 -> "1h 2m", 125 -> "2m", 40 -> "40s", 0 -> "0m". */
export const formatDuration = (secs) => {
  const s = Math.max(0, Math.round(num(secs)));
  if (s === 0) return '0m';
  if (s < 60) return `${s}s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
};
