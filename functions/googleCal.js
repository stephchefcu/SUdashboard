/**
 * Google Calendar (Phase 2) — pure. I/O in googleCalIo.js, HTTP in googleApi.js.
 *
 * A member connects their Google account (OAuth, two scopes):
 *  - calendar.freebusy: WHEN they're busy, never what — merged into the
 *    freeBusy callable's answer, so their classes grey out times too;
 *  - calendar.app.created: a separate "Student Union" calendar the dashboard
 *    creates and fills with their SU meetings and events. It can't see or
 *    change their other calendars.
 * Google lets people untick a scope on its consent page: free/busy is needed,
 * the calendar is optional (canWrite).
 *
 * The refresh token is kept encrypted (AES-256-GCM, a key derived from the
 * OAuth client secret), so a database export alone can't use it.
 */
const crypto = require("crypto");
const cal = require("./calendar");

const CLIENT_ID = "1081014752742-2dftg6tbicnnvqo78jpcl8pchfp61v02.apps.googleusercontent.com";
const SCOPE_FREEBUSY = "https://www.googleapis.com/auth/calendar.freebusy";
const SCOPE_CALENDAR = "https://www.googleapis.com/auth/calendar.app.created";
const SCOPES = [SCOPE_FREEBUSY, SCOPE_CALENDAR];
const CALENDAR_NAME = "Student Union";
const TZ = "Asia/Tashkent";
const TZ_OFFSET_MIN = 5 * 60; // Tashkent: UTC+5, no daylight saving
const DAY = 864e5;

const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Google's consent page. `prompt=consent` so a refresh token always comes back. */
function authUrl({ clientId = CLIENT_ID, redirectUri, state }) {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

/** What the member actually allowed (Google may return fewer scopes than asked). */
function granted(scope) {
  const s = new Set(String(scope || "").split(/\s+/).filter(Boolean));
  return { freeBusy: s.has(SCOPE_FREEBUSY), canWrite: s.has(SCOPE_CALENDAR) };
}

/* ---------- Encrypting the refresh token ---------- */

const keyFrom = (secret) => Buffer.from(crypto.hkdfSync("sha256", Buffer.from(String(secret)), Buffer.from("su-dashboard"), Buffer.from("google-calendar-refresh-token"), 32));

function seal(plain, secret) {
  if (!secret) throw new Error("No secret.");
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const ct = Buffer.concat([c.update(String(plain), "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

/** The token, or null if it can't be read (wrong secret, tampered). */
function unseal(blob, secret) {
  try {
    const [v, iv, tag, ct] = String(blob || "").split(".");
    if (v !== "v1" || !secret) return null;
    const d = crypto.createDecipheriv("aes-256-gcm", keyFrom(secret), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/* ---------- Free/busy ---------- */

/** The window Google is asked about: `from` 00:00 to the day after `to`, Tashkent time. */
const timeWindow = (from, to) => ({ timeMin: `${from}T00:00:00+05:00`, timeMax: `${addDays(to, 1)}T00:00:00+05:00` });

/**
 * Google's busy list ([{ start, end }] as ISO times) as Tashkent day ranges
 * [{ date, start, end }] in minutes, split at midnight, kept inside from..to.
 */
function busyFromGoogle(busy, from, to) {
  const out = [];
  (Array.isArray(busy) ? busy : []).forEach((b) => {
    let s = Date.parse(b && b.start);
    const e = Date.parse(b && b.end);
    if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
    let guard = 0;
    while (s < e && guard++ < 60) {
      const local = new Date(s + TZ_OFFSET_MIN * 60e3);
      const date = local.toISOString().slice(0, 10);
      const startMin = local.getUTCHours() * 60 + local.getUTCMinutes();
      const midnight = Date.parse(`${addDays(date, 1)}T00:00:00Z`) - TZ_OFFSET_MIN * 60e3;
      const stop = Math.min(e, midnight);
      const endMin = stop === midnight ? 24 * 60 : startMin + Math.round((stop - s) / 60e3);
      if (date >= from && date <= to && endMin > startMin) out.push({ date, start: startMin, end: endMin });
      s = stop;
    }
  });
  return out;
}

/* ---------- The "Student Union" calendar ---------- */

/** Google event ids: 5–1024 of a–v and 0–9. Stable per item, so a re-sync updates it. */
const eventId = (kind, id) => `su${crypto.createHash("sha256").update(`${kind}-${id}`).digest("hex").slice(0, 40)}`;

/** The Google event for an SU meeting / event, or null when it has no date or is off. */
function eventBody(kind, item, siteUrl) {
  const t = cal.timeOf(kind, item);
  if (!t) return null;
  const route = kind === "meetings" ? `/app/meetings?open=${encodeURIComponent(item.id)}` : `/app/events?open=${encodeURIComponent(item.id)}`;
  const url = `${siteUrl}${route}`;
  const where = [item.location, item.branch, item.city].filter(Boolean).join(", ").slice(0, 200);
  const about = String((kind === "meetings" ? item.agenda || item.description : item.description) || "").trim().slice(0, 500);
  const body = {
    summary: String(item.title || (kind === "meetings" ? "Meeting" : "Event")).slice(0, 200),
    description: [about, `Open in the SU dashboard: ${url}`].filter(Boolean).join("\n\n"),
    status: String(item.status || "").toLowerCase() === "proposed" ? "tentative" : "confirmed",
    source: { title: "SU Dashboard", url },
    reminders: { useDefault: true },
  };
  if (where) body.location = where;
  if (t.allDay) {
    body.start = { date: t.date };
    body.end = { date: addDays(t.date, 1) };
  } else {
    body.start = { dateTime: `${t.date}T${hhmm(t.start)}:00`, timeZone: TZ };
    body.end = t.end >= 24 * 60
      ? { dateTime: `${addDays(t.date, 1)}T00:00:00`, timeZone: TZ }
      : { dateTime: `${t.date}T${hhmm(t.end)}:00`, timeZone: TZ };
  }
  return body;
}

const hashOf = (body) => crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 16);

/** The member's items between from and to: Map eventId → { body, hash }. */
function desiredEvents({ ids = [], meetings = [], events = [], from, to, siteUrl }) {
  const out = new Map();
  const add = (kind, item) => {
    if (!cal.isOn(kind, item, ids)) return;
    const body = eventBody(kind, item, siteUrl);
    if (!body) return;
    const date = (body.start.date || body.start.dateTime).slice(0, 10);
    if (date < from || date > to) return;
    out.set(eventId(kind, item.id), { body, hash: hashOf(body) });
  };
  meetings.forEach((m) => add("meetings", m));
  events.forEach((e) => add("events", e));
  return out;
}

/**
 * What to change in Google: `synced` is what was written last time
 * ({ eventId: hash }). Unchanged items cost nothing; gone ones are deleted.
 */
function syncPlan(desired, synced = {}) {
  const put = [];
  desired.forEach((v, id) => { if (synced[id] !== v.hash) put.push({ id, body: v.body, hash: v.hash }); });
  const del = Object.keys(synced || {}).filter((id) => !desired.has(id));
  return { put, del };
}

/* ---------- Instant updates (googleCalendarPush) ---------- */

const PUSH_KINDS = ["meetings", "events"];
const PUSH_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const PUSH_MAX_PEOPLE = 60;

/**
 * Whose calendars a saved / deleted item touches: its people now, plus the
 * people the app says it had before (someone taken off, or a deleted item —
 * the doc is gone). Account ids / emails, de-duplicated, capped.
 */
function pushPeople(kind, item, before) {
  const out = new Map();
  const add = (x) => {
    if (typeof x !== "string") return;
    const v = x.trim();
    if (v && v.length <= 200 && !v.includes("/") && !out.has(v.toLowerCase())) out.set(v.toLowerCase(), v);
  };
  if (item) cal.peopleOn(kind, item).forEach(add);
  (Array.isArray(before) ? before : []).slice(0, PUSH_MAX_PEOPLE).forEach(add);
  return [...out.values()].slice(0, PUSH_MAX_PEOPLE);
}

/** Only someone on the item (now or before) or an admin may ask — not anyone for any item. */
const mayPush = (ownIds, people, isAdmin) => isAdmin === true
  || ownIds.some((x) => people.some((p) => p.toLowerCase() === String(x).toLowerCase()));

module.exports = {
  CLIENT_ID, SCOPES, SCOPE_FREEBUSY, SCOPE_CALENDAR, CALENDAR_NAME, TZ,
  authUrl, granted, seal, unseal, timeWindow, busyFromGoogle, eventId, eventBody, desiredEvents, syncPlan,
  PUSH_KINDS, PUSH_ID_RE, pushPeople, mayPush,
};
