import { httpsCallable } from 'firebase/functions';
import { functions, isFirebaseConfigured } from './config';

// Public bot username (e.g. "StudentUnionSU_bot") used to build the deep link.
const BOT_USERNAME = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || '';

/**
 * Ask the backend for a one-time link code and return the t.me deep link the
 * member should open to connect their Telegram account.
 */
export async function connectTelegram() {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  if (!BOT_USERNAME) {
    throw new Error('Telegram bot is not configured yet (missing VITE_TELEGRAM_BOT_USERNAME).');
  }
  const fn = httpsCallable(functions, 'telegramLinkCode');
  const { data } = await fn({});
  return `https://t.me/${BOT_USERNAME}?start=${data.code}`;
}

/**
 * Admin-only: get a Telegram deep link for ANOTHER member, to hand to them
 * directly (e.g. in the union's Telegram group). Self-service linking requires
 * the member to sign in, which the disengaged never do — this is the way out of
 * that loop. The link is single-use and valid for 7 days.
 *
 * The bot username is resolved server-side from the token, so unlike
 * connectTelegram() this doesn't depend on VITE_TELEGRAM_BOT_USERNAME.
 */
export async function adminTelegramLink(targetUid) {
  if (!isFirebaseConfigured || !functions) {
    throw new Error('Firebase is not configured.');
  }
  const fn = httpsCallable(functions, 'adminTelegramLinkCode');
  const { data } = await fn({ targetUid });
  return data; // { url, name, expiresInDays }
}

/**
 * Fire-and-forget targeted Telegram notification. Never blocks the UI or throws
 * — a failed/unconfigured notification must not break the underlying action.
 *   payload: { text, recipientIds?: string[], audience?: 'admins' | 'all' }
 */
export function notifyTelegram(payload) {
  if (!isFirebaseConfigured || !functions || !payload || !payload.text) return;
  try {
    const fn = httpsCallable(functions, 'notifyTelegram');
    fn(payload).catch((err) => console.debug('notifyTelegram skipped:', err?.message || err));
  } catch (err) {
    console.debug('notifyTelegram error:', err);
  }
}

/**
 * Admin-only: send one member the "we miss you" nudge on Telegram. Unlike the
 * fire-and-forget notifyTelegram(), this waits for the result so the admin
 * sees whether it was delivered. Resolves to the number of messages sent (0 =
 * not delivered, e.g. Telegram no longer linked).
 */
export async function sendTelegramNudge(uid, text) {
  if (!isFirebaseConfigured || !functions) throw new Error('Firebase is not configured.');
  const fn = httpsCallable(functions, 'notifyTelegram');
  const { data } = await fn({ text, recipientIds: [String(uid)] });
  return data?.sent || 0;
}

/**
 * Admin-only: member activity for Analytics (see the memberActivity Cloud
 * Function) — { generatedAt, totals, rows }.
 */
export async function fetchMemberActivity() {
  if (!isFirebaseConfigured || !functions) throw new Error('Firebase is not configured.');
  const fn = httpsCallable(functions, 'memberActivity');
  const { data } = await fn({});
  return data;
}

/**
 * Tell the backend a chat message was just sent (chatMessageSent): it stamps
 * the chat's last-message time for unread badges and sends the Telegram
 * notifications. Fire-and-forget — the message is already saved; a failure
 * here only costs the notification.
 */
export function announceChatMessage(kind, id, msgId) {
  if (!isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'chatMessageSent')({ kind, id, msgId })
    .catch((err) => console.warn('chatMessageSent failed:', err?.message || err));
}

/** Tell the backend a kudos was just sent (kudosSent → Telegram to the recipient). Fire-and-forget. */
export function announceKudos(id) {
  if (!isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'kudosSent')({ id })
    .catch((err) => console.warn('kudosSent failed:', err?.message || err));
}

/**
 * Tell a new action item's assignee on Telegram (with a Done button). Fire-and-
 * forget; the function acts only on the caller's own fresh action, once.
 */
export function announceAction(id) {
  if (!isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'actionAssigned')({ id })
    .catch((err) => console.warn('actionAssigned failed:', err?.message || err));
}

/** An RSVP changed: the SU group's post of the event updates its "N going". Fire-and-forget. */
export function announceRsvp(id) {
  if (!isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'rsvpChanged')({ id })
    .catch((err) => console.debug('rsvpChanged skipped:', err?.message || err));
}

/**
 * Change a department Telegram group's settings (Settings → Telegram groups, a
 * department's page): op 'post' (arg: a post kind, toggled), 'lang' (arg),
 * 'quiet' (toggled) or 'unlink'. The server re-checks: an admin or that
 * department's head. Throws on refusal so the UI can say so.
 */
export async function updateTelegramGroup(key, op, arg) {
  if (!isFirebaseConfigured || !functions) throw new Error('Not connected.');
  const fn = httpsCallable(functions, 'telegramGroupUpdate');
  return (await fn({ key, op, ...(arg ? { arg } : {}) })).data;
}

/** A request was just sent: the person asked gets it on Telegram, with buttons. Fire-and-forget. */
export function announceRequest(id) {
  if (!isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'requestSent')({ id })
    .catch((err) => console.warn('requestSent failed:', err?.message || err));
}

/**
 * Accept or decline a request sent to you: { id, accept, slot?, note? }. The
 * server creates the meeting / project (live, or a proposal to your manager).
 * Returns { ok, col, id, status }; throws on refusal.
 */
export async function decideRequestFn({ id, accept, slot = null, note = '' }) {
  if (!isFirebaseConfigured || !functions) throw new Error('Not connected.');
  const fn = httpsCallable(functions, 'requestDecide');
  return (await fn({ id, accept, ...(slot == null ? {} : { slot }), ...(note ? { note } : {}) })).data;
}

/** A dashboard notice was saved with "Also send on Telegram": send it now if it has started. Fire-and-forget. */
export function announceNotice(id) {
  if (!isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'noticeSent')({ id })
    .catch((err) => console.warn('noticeSent failed:', err?.message || err));
}

/** An admin answered a suggestion: tell its author (and thank them when it's done). Fire-and-forget. */
export function announceSuggestionAnswer(id) {
  if (!isFirebaseConfigured || !functions) return;
  httpsCallable(functions, 'suggestionAnswered')({ id })
    .catch((err) => console.warn('suggestionAnswered failed:', err?.message || err));
}
