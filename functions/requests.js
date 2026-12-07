// Requests: one member asks another for a meeting (offering up to 3 times) or
// to take on a project. Pure decisions (unit-tested in requests.test.js); the
// I/O is in requestsIo.js.
//
// A request only ASKS. Accepting it — in the app (requestDecide) or with a
// Telegram button — runs on the server, which creates the meeting / project in
// the RECIPIENT's name, exactly as if they had created it themselves: live
// when that type needs no approval (or they're an admin), otherwise a proposal
// routed to THEIR manager (invariant 5). So a request can never be used to
// skip the approval workflow or to put work in someone's name without them.

const { givenName } = require("./names");
const { t, fmtDate, LANGS } = require("./i18n");

const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const KINDS = ["meeting", "project"];
const COL = { meeting: "meetings", project: "projects" };
const LIVE = { meetings: "upcoming", projects: "todo" };
const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const clip = (s, n) => {
  const x = String(s || "").replace(/\s+/g, " ").trim();
  return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x;
};
const first = (name) => givenName(name, "—");
const lang = (l) => (LANGS.includes(l) ? l : "en");

/** The usable time slots of a meeting request (bad ones dropped). */
function slotsOf(req) {
  return (Array.isArray(req && req.slots) ? req.slots : []).slice(0, 3)
    .filter((s) => s && DATE_RE.test(String(s.date || "")) && (!s.startTime || TIME_RE.test(String(s.startTime))));
}

/** Telegram button data: r:<id>:<0|1|2 = a slot, a = accept (project), x = decline>. */
function parseRequestCallback(data) {
  const m = /^r:([A-Za-z0-9_-]{1,50}):([012ax])$/.exec(String(data || ""));
  if (!m) return null;
  const c = m[2];
  return { action: "request", id: m[1], accept: c !== "x", slot: /\d/.test(c) ? Number(c) : null };
}

/** Is `actor` (a member doc, with id / uid) the one asked? */
const isRecipient = (req, actor) => !!req && !!actor && [actor.id, actor.uid].filter(Boolean).map(String).includes(String(req.to));

/** Why `actor` may not decide this request (null = may). */
function decideDenial({ req, actor, accept, slot }) {
  if (!req || req.status !== "pending") return "gone";
  if (!isRecipient(req, actor)) return "not-yours";
  if (accept && req.kind === "meeting" && !slotsOf(req)[slot]) return "no-slot";
  return null;
}

const DENIAL_REPLY = {
  gone: "That request is no longer open.",
  "not-yours": "That request was sent to someone else.",
  "no-slot": "Pick one of the offered times.",
};

/**
 * The meeting / project an accepted request becomes, in the recipient's name.
 *   recipientId / requesterId: account ids (uid || doc id), as the rules match them.
 *   needsApproval: is approval on for this type (settings/approvals; missing = on)?
 */
function itemFromRequest({ req, newId, recipientId, recipient, requesterId, slot, needsApproval, recipientIsAdmin, nowIso }) {
  const col = COL[req.kind];
  const propose = needsApproval && !recipientIsAdmin;
  const people = [...new Set([requesterId, recipientId].filter(Boolean))];
  const base = {
    id: newId,
    title: clip(req.title, 120),
    description: clip(req.note, 1000),
    status: propose ? "proposed" : LIVE[col],
    proposedBy: recipientId,
    // A proposal goes to the recipient's own manager — never one they pick.
    proposedTo: propose ? ((recipient && recipient.reportsTo) || null) : null,
    createdBy: recipientId,
    createdAt: nowIso,
    requestId: req.id,
    requestedBy: requesterId,
  };
  if (col === "meetings") {
    const s = slotsOf(req)[slot] || {};
    return {
      col,
      data: {
        ...base, date: s.date, startTime: s.startTime || "", endTime: s.endTime || "",
        location: clip(req.location, 120), section: "General", organizer: recipientId, attendees: people,
      },
    };
  }
  return {
    col,
    data: { ...base, priority: "medium", progress: 0, assignedMembers: people, dueDate: DATE_RE.test(String(req.dueDate || "")) ? req.dueDate : "" },
  };
}

/* ---------- Telegram texts ---------- */

const when = (l, s) => `${fmtDate(l, s.date)}${s.startTime ? ` ${s.startTime}` : ""}${s.endTime ? `–${s.endTime}` : ""}`;

/** The request, to the person asked: what, from whom, and the buttons to answer. */
function requestMessage(req, fromName, l = "en", siteUrl = "") {
  const L = lang(l);
  const lines = [t(L, req.kind === "meeting" ? "rq.meeting" : "rq.project", { name: esc(clip(fromName, 60)), title: esc(clip(req.title, 120)) })];
  if (req.note) lines.push(`“${esc(clip(req.note, 400))}”`);
  if (req.kind === "project" && req.dueDate) lines.push(t(L, "rq.due", { date: fmtDate(L, req.dueDate) }));
  if (req.kind === "meeting" && req.location) lines.push(`📍 ${esc(clip(req.location, 80))}`);
  if (req.kind === "meeting") lines.push("", t(L, "rq.pick"));
  lines.push("", `🔗 <b>Open in dashboard</b>\n${siteUrl}/app?request=${encodeURIComponent(req.id)}`);
  const rows = req.kind === "meeting"
    ? slotsOf(req).map((s, i) => [{ text: `✅ ${when(L, s)}`, callback_data: `r:${req.id}:${i}` }])
    : [[{ text: t(L, "rq.accept"), callback_data: `r:${req.id}:a` }]];
  rows.push([{ text: t(L, "rq.decline"), callback_data: `r:${req.id}:x` }]);
  return { text: lines.join("\n"), markup: { inline_keyboard: rows } };
}

/** To the requester once it's decided. */
function resultMessage({ req, accepted, recipientName, item, note, l = "en" }) {
  const L = lang(l);
  const vars = { name: esc(first(recipientName)), title: esc(clip(req.title, 120)) };
  if (!accepted) {
    return t(L, "rq.declined", vars) + (note ? `\n“${esc(clip(note, 300))}”` : "");
  }
  const lines = [t(L, "rq.accepted", vars)];
  if (item && item.date) lines.push(`🗓 ${when(L, { date: item.date, startTime: item.startTime, endTime: item.endTime })}`);
  if (item && item.status === "proposed") lines.push(t(L, "rq.needsOk"));
  return lines.join("\n");
}

/**
 * Has this member sent too many requests lately to ping anyone again? `sent`
 * are their requests (notifiedAt: when the person asked was told). The
 * request itself still exists and shows in the app; only the Telegram ping is
 * skipped, so a member can't flood someone's phone.
 */
const PING_MAX = 5;
const PING_WINDOW_MS = 10 * 60e3;
function tooManyPings(sent, nowMs, max = PING_MAX, windowMs = PING_WINDOW_MS) {
  return (sent || []).filter((r) => r && r.notifiedAt && nowMs - Date.parse(r.notifiedAt) < windowMs).length >= max;
}

module.exports = {
  tooManyPings, ID_RE, KINDS, COL, slotsOf, parseRequestCallback, isRecipient, decideDenial, DENIAL_REPLY, itemFromRequest,
  requestMessage, resultMessage,
};
