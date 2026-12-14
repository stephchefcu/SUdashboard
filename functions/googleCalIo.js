/**
 * Google Calendar (Phase 2) — the I/O. Decisions in googleCal.js, HTTP in googleApi.js.
 *  - googleCalendarStart (callable): a one-time `state` (gcalStates, 15 min)
 *    and Google's consent URL. Redirect: SITE_URL/calendar/google.
 *  - googleCalendarFinish (callable): that page sends { code, state }. Only the
 *    account that started may finish; the code becomes a refresh token, kept
 *    encrypted in gcalTokens/{memberId}. Free/busy must be allowed.
 *  - googleCalendarStatus / googleCalendarDisconnect (callables): own only.
 *    Disconnect deletes the Student Union calendar, tells Google to cancel the
 *    token and deletes it here.
 *  - googleBusy(): calendarIo.freeBusy adds connected people's Google busy
 *    times (times only — Google's free/busy never says what).
 *  - syncMembers() (every 15 min, googleCalendarSync): writes each connected
 *    member's SU meetings and events into their "Student Union" calendar,
 *    only what changed. A former member's connection is cancelled.
 *  - googleCalendarPush (callable): the app calls it after saving or deleting
 *    a meeting / event, or an "I'm going", so the people on it see the change
 *    at once instead of at the next 15-minute run.
 * All of it is behind the admins' switch (settings/calendars.external, missing
 * = off — externalOn below): while off, nothing new connects, nothing syncs and
 * Google busy times aren't asked for. Connections are KEPT, so turning it back
 * on picks up where it left off (the next sync catches up); Status and
 * Disconnect keep working so a member can still remove theirs.
 * gcalStates, gcalTokens, gcalEver and gcalFake are server-only (the rules'
 * catch-all). gcalEver counts everyone who ever connected: an unverified
 * Google app serves 100 people in total, so new connections stop at 95.
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineSecret } = require("firebase-functions/params");
const admin = require("firebase-admin");
const crypto = require("crypto");
const g = require("./googleCal");
const cal = require("./calendar");
const { api, FAKE } = require("./googleApi");
const { SITE_URL, findOwnMemberDoc, isArchivedMember, isStubMember, tashkentToday } = require("./shared");

const GOOGLE_CALENDAR_SECRET = defineSecret("GOOGLE_CALENDAR_SECRET");
const REDIRECT_URI = `${SITE_URL}/calendar/google`;
const STATE_TTL_MS = 15 * 60e3;
const PEOPLE_CAP = 95;
const SYNC_PAST_DAYS = 7;
const SYNC_AHEAD_DAYS = 120;
const MAX_WRITES_PER_RUN = 150;
const DAY = 864e5;
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

const cfg = () => ({ clientId: process.env.GOOGLE_CALENDAR_CLIENT_ID || g.CLIENT_ID, secret: GOOGLE_CALENDAR_SECRET.value(), redirectUri: REDIRECT_URI });
const tokens = (db) => db.collection("gcalTokens");

async function requireOwnMember(request, db) {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const t = request.auth.token || {};
  if (t.approved !== true && t.admin !== true) throw new HttpsError("permission-denied", "Not an active member.");
  const own = await findOwnMemberDoc(db, request.auth.uid, t.email).catch(() => null);
  if (!own || isStubMember(own.data())) throw new HttpsError("failed-precondition", "Your member profile isn't set up yet.");
  if (isArchivedMember(own.data())) throw new HttpsError("permission-denied", "Not an active member.");
  return own;
}

const OFF_MESSAGE = "Calendar connections are turned off for now.";
/** Settings → Workflow → Calendars. One read; missing = off. */
async function externalOn(db) {
  const s = await db.collection("settings").doc("calendars").get().catch(() => null);
  return cal.externalOn(s && s.exists ? s.data() : null);
}

// Access tokens last an hour; keep them for this instance's life.
const accessCache = new Map();
async function accessFor(db, memberId, doc) {
  const hit = accessCache.get(memberId);
  if (hit && hit.until > Date.now() && !FAKE) return hit.token; // (tests flip revocation between calls)
  const { clientId, secret } = cfg();
  const refreshToken = g.unseal(doc.token, secret);
  if (!refreshToken) { await tokens(db).doc(memberId).update({ error: "unreadable" }).catch(() => {}); return null; }
  try {
    const r = await api.accessToken({ who: memberId, refreshToken, clientId, secret });
    accessCache.set(memberId, { token: r.token, until: Date.now() + Math.max(60, r.expiresIn - 120) * 1000 });
    if (doc.error) await tokens(db).doc(memberId).update({ error: null }).catch(() => {});
    return r.token;
  } catch (e) {
    // Revoked at myaccount.google.com, or the password changed: show "connect again".
    if (e.revoked) await tokens(db).doc(memberId).update({ error: "revoked" }).catch(() => {});
    else console.warn("googleCalendar: token refresh failed", memberId, e.message);
    return null;
  }
}

/* ---------- Connect / disconnect ---------- */

exports.googleCalendarStart = onCall({ secrets: [GOOGLE_CALENDAR_SECRET] }, async (request) => {
  const db = admin.firestore();
  const own = await requireOwnMember(request, db);
  if (!(await externalOn(db))) throw new HttpsError("failed-precondition", OFF_MESSAGE);
  const ever = await db.collection("gcalEver").doc(own.id).get();
  if (!ever.exists) {
    const n = (await db.collection("gcalEver").count().get()).data().count;
    if (n >= PEOPLE_CAP) throw new HttpsError("resource-exhausted", "Google Calendar connections are full for now. Use the calendar link instead.");
  }
  const state = crypto.randomBytes(24).toString("base64url");
  await db.collection("gcalStates").doc(state).set({ memberId: own.id, uid: request.auth.uid, createdAt: Date.now() });
  const url = FAKE
    ? `/calendar/google?code=fake-ok&state=${state}`
    : g.authUrl({ clientId: cfg().clientId, redirectUri: REDIRECT_URI, state });
  return { url };
});

exports.googleCalendarFinish = onCall({ secrets: [GOOGLE_CALENDAR_SECRET] }, async (request) => {
  const db = admin.firestore();
  const own = await requireOwnMember(request, db);
  if (!(await externalOn(db))) throw new HttpsError("failed-precondition", OFF_MESSAGE);
  const d = request.data || {};
  const code = String(d.code || "");
  const state = String(d.state || "");
  if (!code || code.length > 2048 || !/^[A-Za-z0-9_-]{16,64}$/.test(state)) throw new HttpsError("invalid-argument", "This link isn't complete. Start again from your profile.");
  // One use only, by the account that started it, within 15 minutes.
  const stateRef = db.collection("gcalStates").doc(state);
  const st = await db.runTransaction(async (tx) => {
    const s = await tx.get(stateRef);
    if (!s.exists) return null;
    tx.delete(stateRef);
    return s.data();
  });
  if (!st || st.uid !== request.auth.uid || st.memberId !== own.id || Date.now() - Number(st.createdAt) > STATE_TTL_MS) {
    throw new HttpsError("permission-denied", "This link has expired. Start again from your profile.");
  }
  const { clientId, secret, redirectUri } = cfg();
  let res;
  try {
    res = await api.exchangeCode({ who: own.id, code, clientId, secret, redirectUri });
  } catch (e) {
    console.warn("googleCalendarFinish: code exchange failed", e.message);
    throw new HttpsError("failed-precondition", "Google didn't accept that. Try connecting again.");
  }
  const ok = g.granted(res.scope);
  if (!res.refresh_token || !ok.freeBusy) {
    if (res.refresh_token) await api.revoke({ who: own.id, token: res.refresh_token });
    throw new HttpsError("failed-precondition", "Tick “See your free/busy” on Google’s page — without it nothing can be shown.");
  }
  const now = new Date().toISOString();
  await tokens(db).doc(own.id).set({
    token: g.seal(res.refresh_token, secret), canWrite: ok.canWrite, uid: request.auth.uid,
    connectedAt: now, calendarId: null, synced: {}, syncedAt: null, error: null,
  });
  await db.collection("gcalEver").doc(own.id).set({ firstAt: now }, { merge: true });
  accessCache.delete(own.id);
  // Fill the Student Union calendar now, not in 15 minutes.
  if (ok.canWrite) await syncMembers(db, [own.id]).catch((e) => console.warn("googleCalendarFinish: first sync failed", e.message));
  return { connected: true, canWrite: ok.canWrite };
});

exports.googleCalendarStatus = onCall(async (request) => {
  const db = admin.firestore();
  const own = await requireOwnMember(request, db);
  const snap = await tokens(db).doc(own.id).get();
  if (!snap.exists) return { connected: false };
  const t = snap.data();
  return { connected: true, since: t.connectedAt, canWrite: !!t.canWrite, syncedAt: t.syncedAt || null, error: t.error || null };
});

async function disconnect(db, memberId) {
  const ref = tokens(db).doc(memberId);
  const snap = await ref.get();
  if (!snap.exists) return false;
  const t = snap.data();
  const refreshToken = g.unseal(t.token, cfg().secret);
  if (refreshToken) {
    const access = await accessFor(db, memberId, t);
    if (access && t.calendarId) await api.deleteCalendar({ who: memberId, token: access, calendarId: t.calendarId });
    await api.revoke({ who: memberId, token: refreshToken });
  }
  accessCache.delete(memberId);
  await ref.delete();
  return true;
}

exports.googleCalendarDisconnect = onCall({ secrets: [GOOGLE_CALENDAR_SECRET] }, async (request) => {
  const db = admin.firestore();
  const own = await requireOwnMember(request, db);
  await disconnect(db, own.id);
  return { connected: false };
});

/* ---------- Busy times for freeBusy ---------- */

/**
 * Google busy ranges for the asked people who connected: { [key]: [{ date, start, end }] }.
 * `people`: [{ key, memberId }]. Anything that fails is simply left out —
 * the picker still shows their SU busy time.
 */
async function googleBusy(db, people, from, to) {
  const asked = people.filter((p) => p.memberId);
  if (!asked.length || !(await externalOn(db))) return {};
  const snaps = await db.getAll(...asked.map((p) => tokens(db).doc(String(p.memberId))));
  const { timeMin, timeMax } = g.timeWindow(from, to);
  const out = {};
  await Promise.all(asked.map(async (p, i) => {
    const s = snaps[i];
    if (!s.exists) return;
    const access = await accessFor(db, s.id, s.data());
    if (!access) return;
    try {
      out[p.key] = g.busyFromGoogle(await api.freeBusy({ who: s.id, token: access, timeMin, timeMax }), from, to);
    } catch (e) {
      console.warn("googleBusy: free/busy failed", s.id, e.message);
    }
  }));
  return out;
}

/* ---------- The Student Union calendar ---------- */

const docs = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
const idsOf = (m) => [m.id, m.uid, m.email].filter(Boolean).map(String);
const between = (db, col, from, to) => db.collection(col).where("date", ">=", from).where("date", "<=", to).get().then(docs);

/** Sync these members (all connected ones when `only` is null). */
async function syncMembers(db, only = null) {
  const tokSnaps = only
    ? (await db.getAll(...only.map((id) => tokens(db).doc(String(id))))).filter((s) => s.exists)
    : (await tokens(db).get()).docs;
  if (!tokSnaps.length) return { members: 0, writes: 0 };
  const today = tashkentToday();
  const from = addDays(today, -SYNC_PAST_DAYS);
  const to = addDays(today, SYNC_AHEAD_DAYS);
  const [meetings, events] = await Promise.all([between(db, "meetings", from, to), between(db, "events", from, to)]);
  let writes = 0;
  for (const s of tokSnaps) {
    const memberId = s.id;
    const t = s.data();
    const m = await db.collection("members").doc(memberId).get();
    // Invariant 7: a former member's connection is cancelled.
    if (!m.exists || isArchivedMember(m.data())) { await disconnect(db, memberId); continue; }
    if (!t.canWrite) continue;
    const access = await accessFor(db, memberId, t);
    if (!access) continue;
    try {
      let calendarId = t.calendarId;
      let synced = t.synced || {};
      if (!calendarId || !(await api.calendarExists({ who: memberId, token: access, calendarId }))) {
        // First time, or they deleted it in Google: make it again and refill.
        calendarId = await api.createCalendar({ who: memberId, token: access, summary: g.CALENDAR_NAME, description: `Your Student Union meetings and events, from the SU Dashboard (${SITE_URL}). Updated by the dashboard — changes made here are overwritten.`, timeZone: g.TZ });
        synced = {};
      }
      const desired = g.desiredEvents({ ids: idsOf({ ...m.data(), id: memberId }), meetings, events, from, to, siteUrl: SITE_URL });
      const plan = g.syncPlan(desired, synced);
      const next = { ...synced };
      for (const p of plan.put) {
        if (writes >= MAX_WRITES_PER_RUN) break;
        await api.putEvent({ who: memberId, token: access, calendarId, id: p.id, body: p.body });
        next[p.id] = p.hash;
        writes += 1;
      }
      for (const id of plan.del) {
        if (writes >= MAX_WRITES_PER_RUN) break;
        await api.deleteEvent({ who: memberId, token: access, calendarId, id });
        delete next[id];
        writes += 1;
      }
      await s.ref.update({ calendarId, synced: next, syncedAt: new Date().toISOString(), error: null });
    } catch (e) {
      console.warn("googleCalendarSync: member failed", memberId, e.message);
      if (e.status === 401 || e.status === 403) await s.ref.update({ error: "refused" }).catch(() => {});
    }
  }
  return { members: tokSnaps.length, writes };
}

exports.googleCalendarSync = onSchedule(
  { schedule: "every 15 minutes", secrets: [GOOGLE_CALENDAR_SECRET] },
  async () => {
    const db = admin.firestore();
    if (!(await externalOn(db))) return; // switched off: one settings read, nothing else
    const r = await syncMembers(db);
    if (r.writes) console.log(`googleCalendarSync: ${r.writes} change(s) for ${r.members} member(s).`);
  },
);

/**
 * A meeting / event was just saved, deleted or RSVP'd in the app: sync the
 * calendars of its people now. { kind, id, people } — `people` are the ones it
 * had before (taken off, or the item is gone); untrusted, but all this can do is
 * bring someone's Student Union calendar up to date with their own SU items.
 * Only someone on the item (or an admin) may ask. Says nothing about who is
 * connected.
 */
exports.googleCalendarPush = onCall({ secrets: [GOOGLE_CALENDAR_SECRET] }, async (request) => {
  const db = admin.firestore();
  const own = await requireOwnMember(request, db);
  const d = request.data || {};
  if (!g.PUSH_KINDS.includes(d.kind) || !g.PUSH_ID_RE.test(String(d.id || ""))) throw new HttpsError("invalid-argument", "Bad item.");
  if (!(await externalOn(db))) return { ok: true };
  const snap = await db.collection(d.kind).doc(String(d.id)).get();
  const people = g.pushPeople(d.kind, snap.exists ? snap.data() : null, d.people);
  if (!people.length || !g.mayPush(idsOf({ ...own.data(), id: own.id }).concat(request.auth.uid), people, request.auth.token.admin)) return { ok: true };

  // Account ids / emails → member doc ids. Only connected members are synced.
  const memberIds = new Set();
  const chunks = [];
  for (let i = 0; i < people.length; i += 30) chunks.push(people.slice(i, i + 30));
  const found = await Promise.all([
    db.getAll(...people.map((p) => db.collection("members").doc(p))),
    ...chunks.map((c) => db.collection("members").where("uid", "in", c).get()),
    ...chunks.map((c) => db.collection("members").where("email", "in", c).get()),
  ]);
  found[0].forEach((s) => { if (s.exists) memberIds.add(s.id); });
  found.slice(1).forEach((q) => q.docs.forEach((s) => memberIds.add(s.id)));
  if (!memberIds.size) return { ok: true };
  const r = await syncMembers(db, [...memberIds]);
  if (r.writes) console.log(`googleCalendarPush: ${r.writes} change(s) for ${d.kind}/${d.id}.`);
  return { ok: true };
});

exports.GOOGLE_CALENDAR_SECRET = GOOGLE_CALENDAR_SECRET;
exports.googleBusy = googleBusy;
exports.externalOn = externalOn;
exports.OFF_MESSAGE = OFF_MESSAGE;
exports.syncMembers = syncMembers;
