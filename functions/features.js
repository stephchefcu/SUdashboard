/**
 * Features switched in code, not in Settings — no admin can turn them on from
 * the app; changing one is a commit (CI deploys it). Twin of
 * src/utils/features.js (a unit test keeps them equal).
 *
 * EXTERNAL_CALENDARS (off since 2026-12-14, the owner's choice — internal
 * calendar only): Google Calendar (googleCalIo.js) and the subscribe link
 * (calendarIo.js). While off: Start / Finish and calendarLink refuse, the sync
 * and push do nothing, freeBusy skips Google, and calendarFeed serves an empty
 * calendar. Connections and links are kept, so turning it on resumes.
 */
const EXTERNAL_CALENDARS = false;

// Browser tests only (emulator + a demo- project, like shared.js RECORD_OUTBOX):
// e2eFlags/calendars { external: true } turns them on, so the code stays tested.
const TEST = process.env.FUNCTIONS_EMULATOR === "true" && /^demo-/.test(String(process.env.GCLOUD_PROJECT || ""));

/** Are outside calendars on? In production this is just the constant — no read. */
async function externalCalendarsOn(db) {
  if (EXTERNAL_CALENDARS) return true;
  if (!TEST || !db) return false;
  const s = await db.collection("e2eFlags").doc("calendars").get().catch(() => null);
  return !!(s && s.exists && s.data().external === true);
}

module.exports = { EXTERNAL_CALENDARS, externalCalendarsOn };
