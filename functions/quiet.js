/**
 * The head's monthly private note: who in their department has gone quiet.
 * Pure — memberCare.sendHeadQuietNotes loads the data and sends it on the 1st.
 *
 * Quiet = took part in the last LOOKBACK_DAYS, nothing in the last QUIET_DAYS —
 * Analytics' "drifting" (a meeting check-in, "I'm going" to an event that
 * happened), plus a task they finished (doneAt). Nobody is listed for having no
 * data at all: check-ins and doneAt are recent, so "never" mostly means "not
 * recorded", and a head shouldn't chase someone for that. New members (joined
 * in the last QUIET_DAYS) and the head themself aren't listed.
 */
const { t, fmtDate } = require("./i18n");

const DAY = 864e5;
const QUIET_DAYS = 30;
const LOOKBACK_DAYS = 120;
const MAX_LISTED = 15;
const tkDay = (ms) => new Date(ms + 5 * 3600e3).toISOString().slice(0, 10);
const lc = (s) => String(s || "").toLowerCase();
const NOT_HELD = ["proposed", "denied", "cancelled"];
const list = (v) => (Array.isArray(v) ? v : []);
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Every member's latest day of taking part (keyed by member id). */
function lastTookPart({ members = [], meetings = [], events = [], tasks = [], nowMs = Date.now() }) {
  const today = tkDay(nowMs);
  const idOf = new Map();
  members.forEach((m) => { if (m && m.id) [m.id, m.uid].filter(Boolean).forEach((k) => idOf.set(String(k), m.id)); });
  const last = new Map();
  const mark = (who, day) => {
    const id = idOf.get(String(who));
    if (id && day && day <= today && day > (last.get(id) || "")) last.set(id, day);
  };
  meetings.forEach((m) => {
    if (!m || !m.date || m.date > today || NOT_HELD.includes(lc(m.status))) return;
    list(m.present).forEach((x) => mark(x, m.date));
  });
  events.forEach((e) => {
    if (!e || !e.date || e.date > today || NOT_HELD.includes(lc(e.status))) return;
    list(e.going).forEach((x) => mark(x, e.date));
  });
  tasks.forEach((k) => {
    if (!k || lc(k.status) !== "done" || !k.doneAt || !k.assignedTo) return;
    const ms = Date.parse(k.doneAt);
    if (!isNaN(ms)) mark(k.assignedTo, tkDay(ms));
  });
  return last;
}

/** The department's quiet people, longest-quiet first: [{ member, last }]. */
function quietPeople({ department, headId, members = [], meetings = [], events = [], tasks = [], nowMs = Date.now() }) {
  const quietSince = tkDay(nowMs - QUIET_DAYS * DAY);
  const lookback = tkDay(nowMs - LOOKBACK_DAYS * DAY);
  const last = lastTookPart({ members, meetings, events, tasks, nowMs });
  return members
    .filter((m) => m && m.id && m.department === department && lc(m.status) !== "archived" && String(m.name || "").trim())
    .filter((m) => !headId || ![m.id, m.uid].filter(Boolean).map(String).includes(String(headId)))
    .filter((m) => !(m.joinDate && String(m.joinDate).slice(0, 10) > quietSince))
    .map((m) => ({ member: m, last: last.get(m.id) || "" }))
    .filter((x) => x.last && x.last >= lookback && x.last < quietSince)
    .sort((a, b) => a.last.localeCompare(b.last) || String(a.member.name).localeCompare(String(b.member.name)));
}

/** The note in the head's language, or null when nobody is quiet. */
function quietNoteText({ department, quiet, lang = "en", siteUrl, nowMs = Date.now() }) {
  if (!quiet || !quiet.length) return null;
  const lines = [t(lang, "hn.title", { dept: esc(department) }), "", t(lang, "hn.intro"), ""];
  quiet.slice(0, MAX_LISTED).forEach((x) => lines.push(t(lang, "hn.line", { name: esc(x.member.name), date: fmtDate(lang, x.last, nowMs) })));
  if (quiet.length > MAX_LISTED) lines.push(`…+${quiet.length - MAX_LISTED}`);
  lines.push("", `<i>${t(lang, "hn.foot")}</i>`);
  lines.push("", `🔗 <b>Open in dashboard</b>\n${siteUrl}/app/departments/${encodeURIComponent(department)}`);
  return lines.join("\n");
}

/** The 1st of the month, from 10:00 Tashkent (the hourly job then sends once per department). */
function headNoteDue(nowMs = Date.now()) {
  const local = new Date(nowMs + 5 * 3600e3);
  return local.getUTCDate() === 1 && local.getUTCHours() >= 10 && local.getUTCHours() < 20;
}

module.exports = { QUIET_DAYS, LOOKBACK_DAYS, lastTookPart, quietPeople, quietNoteText, headNoteDue };
