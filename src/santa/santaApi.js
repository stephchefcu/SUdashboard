// Secret Santa (temporary) — the two callables and the personal link.
// See functions/santa.js for the whole design and how to remove it.
import { httpsCallable } from 'firebase/functions';
import { functions } from '../firebase/config';

const call = (name) => async (data) => (await httpsCallable(functions, name)(data)).data;

/** Public: { op: 'info' | 'join' | 'update', key?, ... } — no sign-in. */
export const santa = call('santa');
/** Admins only (checked on the server): list / settings / edit / delete / start / relink / end. */
export const santaAdmin = call('santaAdmin');

// The personal link is /santa#k=<key>. The key is a random secret (only its
// hash is stored), not personal data. It's kept on this device so /santa
// opens straight to "your person"; deliberately not an `su-` key, so signing
// out of the dashboard doesn't lose a guest's Secret Santa.
const STORE = 'santa-key';
const KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** Take a key from the URL (#k=…) into storage and out of the address bar; return the current key. */
export function takeKey() {
  try {
    const m = window.location.hash.match(/k=([^&]+)/);
    if (m && KEY_RE.test(m[1])) {
      window.localStorage.setItem(STORE, m[1]);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    return window.localStorage.getItem(STORE) || '';
  } catch {
    return '';
  }
}

export function saveKey(key) {
  try { window.localStorage.setItem(STORE, key); } catch { /* private mode: the link still works */ }
}

export function forgetKey() {
  try { window.localStorage.removeItem(STORE); } catch { /* nothing to forget */ }
}

export const linkFor = (key) => `${window.location.origin}/santa#k=${key}`;

/** Copy text; true when it worked. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** "in 5 days" / "tomorrow" / "today" / "" (past or no date). Dates are Tashkent days. */
export function whenLabel(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '';
  const today = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 864e5);
  if (days < 0) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

/** "Fri 19 Dec" from YYYY-MM-DD. */
export function dateLabel(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '';
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}
