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
