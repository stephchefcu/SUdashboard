// The item notices (a project / event / meeting / announcement was proposed,
// created, changed, approved, cancelled …), built on the SERVER for each
// recipient: in their language, saying what changed, and why they got it.
// Pure; unit-tested in notices.test.js. index.js (notifyTelegram) does the I/O.
//
// The client only reports WHAT changed (`changes`, see describeChanges in
// src/utils/telegramMessage.js). That report is untrusted: cleanChanges keeps
// known fields and short values only, and everything shown is escaped.

const { t, heading, fmtDate, fmtWhen } = require("./i18n");

const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const clip = (s, n) => {
  const x = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x;
};
const lc = (s) => String(s == null ? "" : s).trim().toLowerCase();
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

const NOTICE_COLS = new Set(["projects", "events", "meetings", "announcements"]);
/** The fields whose change is news, per collection. Anything else (descriptions, notes, progress, RSVPs) sends nothing. */
const CHANGE_FIELDS = {
  projects: ["title", "status", "priority", "dueDate", "people"],
  events: ["title", "status", "date", "time", "endTime", "location", "city", "branch", "people"],
  meetings: ["title", "status", "date", "startTime", "endTime", "location", "people"],
  announcements: ["title", "status"],
};
const DATE_FIELDS = new Set(["date", "dueDate"]);

/** Keep only well-formed changes for this collection (untrusted input). */
function cleanChanges(col, raw) {
  const allowed = new Set(CHANGE_FIELDS[col] || []);
  const ids = (a) => (Array.isArray(a) ? a.map(String).filter((x) => ID_RE.test(x)).slice(0, 30) : []);
  const val = (v) => (v == null ? "" : clip(v, 200));
  const out = [];
  (Array.isArray(raw) ? raw : []).slice(0, 12).forEach((c) => {
    if (!c || !allowed.has(c.field) || out.some((o) => o.field === c.field)) return;
    if (c.field === "people") {
      const added = ids(c.added);
      const removed = ids(c.removed);
      if (added.length || removed.length) out.push({ field: "people", added, removed });
      return;
    }
    const from = val(c.from);
    const to = val(c.to);
    if (from !== to) out.push({ field: c.field, from, to });
  });
  return out;
}

/** Which heading: proposal / new / changed / approved / declined / cancelled / completed / deleted. */
function noticeKind(col, item, action, changes = []) {
  if (action === "deleted") return "deleted";
  if (action === "published") return "approved";
  const st = lc(item && item.status);
  if (st === "proposed") return action === "created" ? "proposal" : "changed";
  if (action === "created") return "new";
  if (changes.some((c) => c.field === "status")) {
    if (st === "denied") return "declined";
    if (st === "cancelled") return "cancelled";
    if (st === "completed" || st === "done") return "completed";
  }
  return "changed";
}

function showValue(lang, field, v, nowMs) {
  if (v === "" || v == null) return "—";
  if (field === "status") return esc(t(lang, `st.${lc(v)}`) === `st.${lc(v)}` ? v : t(lang, `st.${lc(v)}`));
  if (field === "priority") return esc(t(lang, `pr.${lc(v)}`) === `pr.${lc(v)}` ? v : t(lang, `pr.${lc(v)}`));
  if (DATE_FIELDS.has(field)) return esc(fmtDate(lang, v, nowMs));
  return esc(clip(v, 60));
}

/** "• Due date: Mon 16 Nov → Wed 18 Nov" lines; people as "+Ali, −Bek". */
function changeLines(lang, changes, names = {}, nowMs) {
  return changes.map((c) => {
    const label = t(lang, `f.${c.field}`);
    if (c.field === "people") {
      const nm = (id) => esc(clip(names[id] || "?", 30));
      const list = [...c.added.map((id) => `+${nm(id)}`), ...c.removed.map((id) => `−${nm(id)}`)];
      const shown = list.slice(0, 6).join(", ") + (list.length > 6 ? ` +${list.length - 6}` : "");
      return `• ${label}: ${shown}`;
    }
    if (!c.to) return `• ${label}: ${showValue(lang, c.field, c.from, nowMs)} → ${esc(t(lang, "removed"))}`;
    if (!c.from) return `• ${label}: ${showValue(lang, c.field, c.to, nowMs)}`;
    return `• ${label}: ${showValue(lang, c.field, c.from, nowMs)} → ${showValue(lang, c.field, c.to, nowMs)}`;
  });
}

function placeOf(col, item) {
  if (col === "meetings") return item.location || "";
  return [item.city, item.branch].filter(Boolean).join(" · ") || item.location || "";
}

/**
 * The notice text (no link — the caller adds the Open button). `item` is the
 * stored document (null when deleted: then `title` names it).
 */
function buildNotice({ lang = "en", col, item, action, changes = [], names = {}, title, nowMs = Date.now() }) {
  const it = item || {};
  const kind = noticeKind(col, it, action, changes);
  const name = esc(clip(it.title || it.name || title || "", 120)) || "—";
  const lines = [heading(lang, col, kind) + name];
  const full = ["new", "proposal", "approved"].includes(kind);
  if (kind !== "deleted" && kind !== "changed") {
    if (col === "events") {
      const when = fmtWhen(lang, it.date, it.time, it.endTime, nowMs);
      if (when) lines.push(`🗓 ${esc(when)}`);
      if (full && placeOf(col, it)) lines.push(`📍 ${esc(clip(placeOf(col, it), 80))}`);
    } else if (col === "meetings") {
      const when = fmtWhen(lang, it.date, it.startTime, it.endTime, nowMs);
      if (when) lines.push(`🗓 ${esc(when)}`);
      if (full && placeOf(col, it)) lines.push(`📍 ${esc(clip(placeOf(col, it), 80))}`);
    } else if (col === "projects" && full && it.dueDate) {
      lines.push(esc(t(lang, "due", { date: fmtDate(lang, it.dueDate, nowMs) })));
    } else if (col === "announcements" && full) {
      const body = clip(it.content || it.message, 200);
      if (body) lines.push(`“${esc(body)}”`);
    }
  }
  if (lc(it.status) === "proposed" && kind !== "deleted") lines.push(t(lang, "waiting"));
  // The heading already says approved / cancelled / …: list only the other changes.
  const shown = kind === "changed" ? changes : changes.filter((c) => c.field !== "status");
  if (shown.length && kind !== "deleted" && kind !== "new" && kind !== "proposal") {
    lines.push("", t(lang, "changedHead"), ...changeLines(lang, shown, names, nowMs));
  }
  return { text: lines.join("\n"), kind };
}

/**
 * Why this person got it, or null: the most specific reason first. `ids` are
 * the recipient's own identifiers (member id, uid, email) — legacy items may
 * name people by email.
 */
function whyKey(col, item, ids, { isAdmin = false, broadcast = false } = {}) {
  const it = item || {};
  const mine = new Set(ids.filter(Boolean).map((x) => lc(x)));
  const is = (v) => v != null && mine.has(lc(v));
  const inList = (a) => Array.isArray(a) && a.some(is);
  const proposed = lc(it.status) === "proposed";
  if (proposed && is(it.proposedTo)) return "why.approver";
  if (is(it.proposedBy)) return "why.proposer";
  if (col === "projects") {
    if (is(it.createdBy)) return "why.lead";
    if (inList(it.assignedMembers)) return "why.onProject";
  }
  if (col === "events") {
    if (is(it.organizer)) return "why.organiser";
    if (inList(it.going)) return "why.going";
    if (inList(it.assignedMembers) || is(it.createdBy)) return "why.team";
  }
  if (col === "meetings") {
    if (is(it.organizer)) return "why.organiser";
    if (inList(it.attendees)) return "why.invited";
  }
  if (broadcast) return "why.all";
  if (proposed && isAdmin) return "why.approver";
  if (isAdmin) return "why.admin";
  return null;
}

const whyLine = (lang, key) => (key ? `\n\n<i>ℹ️ ${esc(t(lang, key))}</i>` : "");
const FOOTER_AT = /\n*🔗 <b>Open in dashboard<\/b>\n\S+\s*$/;
/** The "why" line, placed before the text's dashboard link (which becomes the Open button). */
function addWhy(text, lang, key) {
  const line = whyLine(lang, key);
  if (!line) return text;
  const m = FOOTER_AT.exec(text);
  return m ? `${text.slice(0, m.index)}${line}${text.slice(m.index)}` : text + line;
}

/* ---------- Bundling: several quick edits become one message ---------- */

const CHANGE_RE = /^• ([^:]+): (.*)$/;
const ARROW = " → ";

/**
 * Merge a newer "changed" notice into the one sent a few minutes ago (same
 * item, same person): the newer text, with every change line from both —
 * "Due: A → B" then "Due: B → C" becomes "Due: A → C" (dropped if back to A).
 */
function mergeNotices(prevText, newText) {
  const parse = (text) => {
    const lines = String(text || "").split("\n");
    const at = lines.findIndex((l) => CHANGE_RE.test(l));
    if (at < 0) return { lines, at: -1, end: -1, changes: [] };
    let end = at;
    while (end < lines.length && CHANGE_RE.test(lines[end])) end += 1;
    const changes = lines.slice(at, end).map((l) => {
      const [, label, rest] = CHANGE_RE.exec(l);
      const i = rest.indexOf(ARROW);
      return i < 0 ? { label, value: rest } : { label, from: rest.slice(0, i), to: rest.slice(i + ARROW.length) };
    });
    return { lines, at, end, changes };
  };
  const a = parse(prevText);
  const b = parse(newText);
  if (b.at < 0) return newText;
  const merged = [];
  const order = [...a.changes, ...b.changes].map((c) => c.label).filter((l, i, arr) => arr.indexOf(l) === i);
  order.forEach((label) => {
    const p = a.changes.find((c) => c.label === label);
    const n = b.changes.find((c) => c.label === label);
    if (!n) { merged.push(p); return; }
    if (!p) { merged.push(n); return; }
    if (n.value != null || p.value != null) {
      // No arrow (people): keep both sides' entries, newest last, no repeats.
      const parts = [...String(p.value ?? `${p.from}${ARROW}${p.to}`).split(", "), ...String(n.value ?? `${n.from}${ARROW}${n.to}`).split(", ")];
      merged.push({ label, value: parts.filter((x, i, arr) => arr.lastIndexOf(x) === i).join(", ") });
      return;
    }
    if (p.from !== n.to) merged.push({ label, from: p.from, to: n.to });
  });
  const mergedLines = merged.map((c) => (c.value != null ? `• ${c.label}: ${c.value}` : `• ${c.label}: ${c.from}${ARROW}${c.to}`));
  // Everything was changed back: drop the "What changed" heading (and its blank line) too.
  const head = mergedLines.length ? b.at : Math.max(0, b.at - 2);
  return [...b.lines.slice(0, head), ...mergedLines, ...b.lines.slice(b.end)].join("\n");
}

/**
 * Notices a member's action sends that aren't about an item's fields — built here from
 * the stored data, never from the client's text (a member could otherwise send their
 * own words, links included, to every admin through the bot).
 */
function joinNoticeText(name, title) {
  return `🙋 <b>${esc(clip(name, 80)) || "A member"}</b> joined project <b>${esc(clip(title, 120)) || "a project"}</b>`;
}
function suggestionNoticeText(title, message) {
  const body = clip(message, 200);
  return `💡 <b>New suggestion:</b> ${esc(clip(title, 120)) || "—"}` + (body ? `\n“${esc(body)}”` : "");
}

module.exports = { joinNoticeText, suggestionNoticeText, NOTICE_COLS, CHANGE_FIELDS, cleanChanges, noticeKind, buildNotice, changeLines, whyKey, whyLine, addWhy, mergeNotices };
