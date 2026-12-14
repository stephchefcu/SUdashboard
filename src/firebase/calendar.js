import { httpsCallable } from 'firebase/functions';
import { functions, isFirebaseConfigured } from './config';

// Calendars (functions/calendarIo.js). freeBusy returns only WHEN people are
// busy — never what — so a member can pick a time without seeing anyone's
// private meetings.

/** { from, to, people: { [id]: { busy: [{ date, start, end }], allDay: [date] } } } */
export async function fetchFreeBusy(people, from, days = 7, skipMeeting = null) {
  if (!isFirebaseConfigured || !functions) throw new Error('Not connected.');
  return (await httpsCallable(functions, 'freeBusy')({ people, from, days, ...(skipMeeting ? { skipMeeting } : {}) })).data;
}

/** My private calendar link: { url, webcal, createdAt, lastFetchedAt } (reset: a new one; remove: none). */
export async function fetchCalendarLink({ reset = false, remove = false } = {}) {
  if (!isFirebaseConfigured || !functions) throw new Error('Not connected.');
  return (await httpsCallable(functions, 'calendarLink')({ reset, remove })).data;
}

// Google Calendar (functions/googleCalIo.js).
const call = async (name, data = {}) => {
  if (!isFirebaseConfigured || !functions) throw new Error('Not connected.');
  return (await httpsCallable(functions, name)(data)).data;
};
/** { url } — Google's consent page (in the emulators, straight back to /calendar/google). */
export const startGoogleCalendar = () => call('googleCalendarStart');
/** After Google sends the member back: { connected, canWrite }. */
export const finishGoogleCalendar = (code, state) => call('googleCalendarFinish', { code, state });
/** { connected, since, canWrite, syncedAt, error } */
export const googleCalendarStatus = () => call('googleCalendarStatus');
export const disconnectGoogleCalendar = () => call('googleCalendarDisconnect');

// Who an item's calendar entry belongs to — functions/calendar.js peopleOn.
const peopleOn = (kind, item) => {
  const it = item || {};
  const list = (x) => (Array.isArray(x) ? x : []);
  const more = kind === 'meetings' ? list(it.attendees) : [...list(it.assignedMembers), ...list(it.going)];
  return [it.organizer, it.proposedBy, ...more].filter((x) => typeof x === 'string' && x);
};

// Outside calendars switched on (settings/calendars.external)? Set by
// DataContext from the live settings; while off, no push is sent at all.
let pushOn = false;
export function setCalendarPush(on) { pushOn = !!on; }

/**
 * A meeting / event was just saved, deleted or RSVP'd: put the change in its
 * people's Google Calendars now, not at the next 15-minute sync. `before` is
 * the item as it was (people taken off, or a deleted item). Fire-and-forget.
 */
export function pushCalendar(kind, id, before = null) {
  if (!pushOn || !isFirebaseConfigured || !functions || !['meetings', 'events'].includes(kind) || !id) return;
  httpsCallable(functions, 'googleCalendarPush')({ kind, id: String(id), people: [...new Set(peopleOn(kind, before))].slice(0, 60) })
    .catch((err) => console.debug('googleCalendarPush skipped:', err?.message || err));
}
