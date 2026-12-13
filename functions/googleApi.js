/**
 * Google OAuth + Calendar over HTTP — the only file that talks to Google.
 * Every call takes `who` (the member id); the real client ignores it, the
 * emulator's stand-in uses it.
 *
 * In the emulators of a demo- project (browser tests) Google is never called:
 * `fake` keeps everything in Firestore — gcalFake/{memberId} holds the busy
 * times a test sets ({ busy: [{ start, end }] }) and the events the sync wrote
 * ({ calendarId, events: { id: body } }). A code "fake-denied" acts like a
 * member who unticked the free/busy box; "fake-revoked" refresh tokens fail.
 */
const admin = require("firebase-admin");
const crypto = require("crypto");
const { FieldValue } = require("firebase-admin/firestore");

const FAKE = process.env.FUNCTIONS_EMULATOR === "true" && /^demo-/.test(String(process.env.GCLOUD_PROJECT || ""));
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3";
const TIMEOUT_MS = 8000;

class GoogleError extends Error {
  constructor(status, message, revoked = false) { super(message); this.status = status; this.revoked = revoked; }
}

async function call(url, { method = "GET", token, json, form } = {}) {
  const headers = {};
  let body;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) { headers["Content-Type"] = "application/json"; body = JSON.stringify(json); }
  if (form) { headers["Content-Type"] = "application/x-www-form-urlencoded"; body = new URLSearchParams(form).toString(); }
  const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!res.ok) {
    const msg = (data && (data.error_description || (data.error && data.error.message) || data.error)) || `HTTP ${res.status}`;
    throw new GoogleError(res.status, String(msg), data && data.error === "invalid_grant");
  }
  return data;
}

const real = {
  async exchangeCode({ code, clientId, secret, redirectUri }) {
    return call(TOKEN_URL, { method: "POST", form: { code, client_id: clientId, client_secret: secret, redirect_uri: redirectUri, grant_type: "authorization_code" } });
  },
  async accessToken({ refreshToken, clientId, secret }) {
    const d = await call(TOKEN_URL, { method: "POST", form: { refresh_token: refreshToken, client_id: clientId, client_secret: secret, grant_type: "refresh_token" } });
    return { token: d.access_token, expiresIn: Number(d.expires_in) || 3000 };
  },
  async revoke({ token }) {
    await call(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => {});
  },
  async freeBusy({ token, timeMin, timeMax }) {
    const d = await call(`${API}/freeBusy`, { method: "POST", token, json: { timeMin, timeMax, timeZone: "Asia/Tashkent", items: [{ id: "primary" }] } });
    return (d && d.calendars && d.calendars.primary && d.calendars.primary.busy) || [];
  },
  async calendarExists({ token, calendarId }) {
    try { await call(`${API}/calendars/${encodeURIComponent(calendarId)}`, { token }); return true; } catch (e) { if (e.status === 404 || e.status === 410) return false; throw e; }
  },
  async createCalendar({ token, summary, description, timeZone }) {
    return (await call(`${API}/calendars`, { method: "POST", token, json: { summary, description, timeZone } })).id;
  },
  async deleteCalendar({ token, calendarId }) {
    await call(`${API}/calendars/${encodeURIComponent(calendarId)}`, { method: "DELETE", token }).catch(() => {});
  },
  async putEvent({ token, calendarId, id, body }) {
    const base = `${API}/calendars/${encodeURIComponent(calendarId)}/events`;
    try {
      await call(`${base}/${id}`, { method: "PUT", token, json: body });
    } catch (e) {
      if (e.status !== 404) throw e;
      try { await call(base, { method: "POST", token, json: { ...body, id } }); }
      catch (e2) {
        // Made meanwhile by another run (the 15-minute sync and an instant update at once).
        if (e2.status !== 409) throw e2;
        await call(`${base}/${id}`, { method: "PUT", token, json: body });
      }
    }
  },
  async deleteEvent({ token, calendarId, id }) {
    try { await call(`${API}/calendars/${encodeURIComponent(calendarId)}/events/${id}`, { method: "DELETE", token }); } catch (e) { if (![404, 410].includes(e.status)) throw e; }
  },
};

const fakeDoc = (who) => admin.firestore().collection("gcalFake").doc(String(who));
const fake = {
  async exchangeCode({ code }) {
    if (code === "fake-denied") return { refresh_token: `fake-rt-${crypto.randomBytes(6).toString("hex")}`, scope: "https://www.googleapis.com/auth/calendar.app.created" };
    if (!String(code).startsWith("fake-")) throw new GoogleError(400, "invalid_grant", true);
    return { refresh_token: `fake-rt-${crypto.randomBytes(6).toString("hex")}`, scope: "https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.app.created" };
  },
  async accessToken({ who }) {
    const d = (await fakeDoc(who).get()).data() || {};
    if (d.revoked) throw new GoogleError(400, "invalid_grant", true);
    return { token: `fake-at-${who}`, expiresIn: 3000 };
  },
  async revoke({ who }) { await fakeDoc(who).set({ revokedAt: new Date().toISOString() }, { merge: true }); },
  async freeBusy({ who }) { return ((await fakeDoc(who).get()).data() || {}).busy || []; },
  async calendarExists({ who, calendarId }) { return ((await fakeDoc(who).get()).data() || {}).calendarId === calendarId; },
  async createCalendar({ who, summary }) {
    const calendarId = `fake-cal-${crypto.randomBytes(4).toString("hex")}`;
    await fakeDoc(who).set({ calendarId, calendarName: summary, events: {} }, { merge: true });
    return calendarId;
  },
  async deleteCalendar({ who }) { await fakeDoc(who).set({ calendarId: null, events: {} }, { merge: true }); },
  async putEvent({ who, id, body }) { await fakeDoc(who).set({ events: { [id]: body } }, { merge: true }); },
  async deleteEvent({ who, id }) { await fakeDoc(who).update({ [`events.${id}`]: FieldValue.delete() }).catch(() => {}); },
};

module.exports = { api: FAKE ? fake : real, FAKE, GoogleError };
