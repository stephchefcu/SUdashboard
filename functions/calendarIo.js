/**
 * Calendars (decisions in calendar.js):
 *  - freeBusy (callable, any active member): when the asked people are busy —
 *    times only, never what — for "Ask for a meeting" and "Find a time".
 *    Meetings are private in the database, so the server reads them and only
 *    ranges leave it.
 *    A member who connected Google Calendar (googleCalIo.js) adds their
 *    Google busy times too — also times only.
 *  - calendarLink (callable): the caller's private subscribe link (make one,
 *    or a new one — the old stops working).
 *  - calendarFeed (HTTP, the link itself): their SU meetings and events as an
 *    .ics calendar for Apple / Google Calendar to subscribe to. The key in the
 *    link is the only authority; it reads that member's own items only.
 * The subscribe link is behind EXTERNAL_CALENDARS (functions/features.js — in
 * code, off; no admin can switch it): while off, calendarLink makes none and the feed serves an
 * empty calendar (so phones drop the old entries). Keys are kept, so turning
 * it back on fills the same links again. freeBusy works either way.
 * Keys live in calendarFeeds/{key} and calendarFeedOwners/{memberId} —
 * server-only (the rules' catch-all denies both).
 */
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const admin = require("firebase-admin");
const crypto = require("crypto");
const cal = require("./calendar");
const gcal = require("./googleCalIo");
const { SITE_URL, findOwnMemberDoc, isArchivedMember, isStubMember, tashkentToday } = require("./shared");

const DAY = 864e5;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const MAX_PEOPLE = 10;
const MAX_DAYS = 28;
const FEED_PAST_DAYS = 30;
const FEED_AHEAD_DAYS = 180;

/** The caller must be an active member (claim + not archived) — the rules' isApproved(). */
async function requireActive(request, db) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const t = request.auth.token || {};
  if (t.approved !== true && t.admin !== true) throw new HttpsError("permission-denied", "Not an active member.");
  const own = await findOwnMemberDoc(db, request.auth.uid, t.email).catch(() => null);
  if (own && isArchivedMember(own.data())) throw new HttpsError("permission-denied", "Not an active member.");
  return own;
}

const docs = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
const idsOf = (m) => [m.id, m.uid, m.email].filter(Boolean).map(String);
const between = (db, col, from, to) => db.collection(col).where("date", ">=", from).where("date", "<=", to).get().then(docs);

exports.freeBusy = onCall({ secrets: [gcal.GOOGLE_CALENDAR_SECRET] }, async (request) => {
  const db = admin.firestore();
  await requireActive(request, db);
  const d = request.data || {};
  const asked = [...new Set((Array.isArray(d.people) ? d.people : []).map(String))].filter((x) => x && x.length <= 128);
  if (!asked.length || asked.length > MAX_PEOPLE) throw new HttpsError("invalid-argument", `Ask about 1–${MAX_PEOPLE} people.`);
  const today = tashkentToday();
  const from = DATE_RE.test(String(d.from || "")) ? String(d.from) : today;
  const days = Math.min(Math.max(Number(d.days) || 7, 1), MAX_DAYS);
  if (from < addDays(today, -1) || from > addDays(today, 180)) throw new HttpsError("invalid-argument", "Pick a date nearer today.");
  const to = addDays(from, days - 1);

  const members = docs(await db.collection("members").get());
  const people = asked.map((key) => {
    const m = members.find((x) => String(x.id) === key || String(x.uid || "") === key);
    // A former member or an unknown id: no calendar (an empty one, not an error).
    const active = m && !isArchivedMember(m) && !isStubMember(m);
    return { key, ids: active ? idsOf(m) : [], memberId: active ? String(m.id) : null };
  });
  const [meetings, events, extraBusy] = await Promise.all([
    between(db, "meetings", from, to), between(db, "events", from, to),
    // A connected Google Calendar adds its busy times (times only).
    gcal.googleBusy(db, people, from, to).catch((e) => { console.warn("freeBusy: Google busy failed", e.message); return {}; }),
  ]);
  // The meeting being edited doesn't count against its own new time. Leaving
  // one out only frees time, so it can't reveal anything.
  const skip = typeof d.skipMeeting === "string" && d.skipMeeting.length <= 128 ? d.skipMeeting : null;
  const counted = skip ? meetings.filter((m) => m.id !== skip) : meetings;
  return { from, to, people: cal.freeBusy({ people, meetings: counted, events, from, to, extraBusy }) };
});

/** The feed's address, here or in the emulator. */
function feedUrl(key) {
  const project = process.env.GCLOUD_PROJECT || "su-dashboard-e7250";
  const base = process.env.FUNCTIONS_EMULATOR === "true"
    ? `http://127.0.0.1:5001/${project}/us-central1/calendarFeed`
    : `https://us-central1-${project}.cloudfunctions.net/calendarFeed`;
  return `${base}?k=${key}`;
}
const links = (key) => { const https = feedUrl(key); return { url: https, webcal: https.replace(/^https?:/, "webcal:") }; };

exports.calendarLink = onCall(async (request) => {
  const db = admin.firestore();
  const own = await requireActive(request, db);
  if (!own || isStubMember(own.data())) throw new HttpsError("failed-precondition", "Your member profile isn't set up yet.");
  const ownerRef = db.collection("calendarFeedOwners").doc(own.id);
  const reset = (request.data || {}).reset === true;
  const remove = (request.data || {}).remove === true;
  if (!remove && !(await gcal.externalOn(db))) throw new HttpsError("failed-precondition", gcal.OFF_MESSAGE);
  const current = await ownerRef.get();
  const old = current.exists ? current.data() : null;
  if (old && !reset && !remove) {
    const feed = await db.collection("calendarFeeds").doc(old.key).get();
    return { ...links(old.key), createdAt: old.createdAt, lastFetchedAt: (feed.exists && feed.data().lastFetchedAt) || null };
  }
  const batch = db.batch();
  if (old) batch.delete(db.collection("calendarFeeds").doc(old.key));
  if (remove) {
    batch.delete(ownerRef);
    await batch.commit();
    return { removed: true };
  }
  const key = crypto.randomBytes(32).toString("base64url");
  const createdAt = new Date().toISOString();
  batch.set(db.collection("calendarFeeds").doc(key), { memberId: own.id, createdAt });
  batch.set(ownerRef, { key, createdAt });
  await batch.commit();
  return { ...links(key), createdAt, lastFetchedAt: null };
});

exports.calendarFeed = onRequest(async (req, res) => {
  const key = String(req.query.k || "");
  if (req.method !== "GET" && req.method !== "HEAD") { res.status(405).send("Method not allowed"); return; }
  if (!cal.FEED_KEY_RE.test(key)) { res.status(404).send("Not found"); return; }
  const db = admin.firestore();
  const feedRef = db.collection("calendarFeeds").doc(key);
  const feed = await feedRef.get();
  if (!feed.exists) { res.status(404).send("Not found"); return; }
  const memberSnap = await db.collection("members").doc(String(feed.data().memberId)).get();
  // A former member's link stops working (invariant 7).
  if (!memberSnap.exists || isArchivedMember(memberSnap.data())) { res.status(404).send("Not found"); return; }
  const member = { ...memberSnap.data(), id: memberSnap.id };
  const today = tashkentToday();
  const from = addDays(today, -FEED_PAST_DAYS);
  const to = addDays(today, FEED_AHEAD_DAYS);
  // Switched off: an empty calendar, so subscribed phones drop the entries
  // instead of keeping stale ones. The link itself is kept for later.
  const on = await gcal.externalOn(db);
  const [meetings, events] = on ? await Promise.all([between(db, "meetings", from, to), between(db, "events", from, to)]) : [[], []];
  const body = cal.feedIcs({ ids: idsOf(member), meetings, events, from, to, siteUrl: SITE_URL });
  // When a calendar app last read it: the profile shows it as "connected".
  if (on) feedRef.update({ lastFetchedAt: new Date().toISOString() }).catch(() => {});
  res.set("Content-Type", "text/calendar; charset=utf-8");
  res.set("Content-Disposition", "inline; filename=\"student-union.ics\"");
  res.set("Cache-Control", "private, max-age=900");
  res.set("X-Robots-Tag", "noindex");
  res.status(200).send(body);
});
