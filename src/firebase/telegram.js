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
