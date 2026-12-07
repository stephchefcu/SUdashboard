import { httpsCallable } from 'firebase/functions';
import { functions, isFirebaseConfigured } from './config';

/** The member fields the public `directory` mirrors (plus status: archiving drops the entry). */
const DIRECTORY_FIELDS = ['name', 'role', 'department', 'status'];

/** Did this member write change anything the directory shows? (`before` undefined = a new member.) */
export const touchesDirectory = (before, after) =>
  !before || DIRECTORY_FIELDS.some((f) => (before[f] ?? '') !== (after?.[f] ?? ''));

/**
 * Tell the backend these member docs just changed (memberChanged): it copies
 * their public name / role / department into the directory now, instead of the
 * hourly syncDirectory backstop. Fire-and-forget — the member doc is saved either way.
 */
export function announceMemberChange(ids) {
  const list = [...new Set((ids || []).map(String))].slice(0, 50);
  if (!list.length || !isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'memberChanged')({ ids: list })
    .catch((err) => console.warn('memberChanged failed:', err?.message || err));
}
