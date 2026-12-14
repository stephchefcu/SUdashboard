/**
 * Features that are switched in code, not in Settings — on purpose, so no
 * admin can turn them on from the app. Changing one is a commit (CI deploys it).
 *
 * EXTERNAL_CALENDARS: Connect Google Calendar and the private subscribe link
 * (profile → Your calendar), and "Add to calendar" on events and meetings.
 * Off since 2026-12-14 — the owner's choice: the SU uses the internal calendar
 * only (the free-time picker, from SU meetings and events), which works either
 * way. The server has its own copy (functions/features.js; a unit test keeps
 * them equal) and decides for itself.
 */
export const EXTERNAL_CALENDARS = false;

/**
 * Browser tests only: window.__SU_EXTERNAL_CALENDARS__ turns them on in an
 * emulator build (VITE_USE_EMULATORS), so the code stays tested while off.
 * Production builds compile this branch away.
 */
export function externalCalendarsOn() {
  if (EXTERNAL_CALENDARS) return true;
  return import.meta.env.VITE_USE_EMULATORS === '1' && typeof window !== 'undefined' && window.__SU_EXTERNAL_CALENDARS__ === true;
}
