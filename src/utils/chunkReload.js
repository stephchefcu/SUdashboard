import { lazy } from 'react';

/**
 * After a deploy, a tab that was open on the old version still asks for the
 * old version's page files (Settings-abc123.js…). Hosting has replaced them,
 * so the import fails — Safari says "Importing a module script failed.",
 * Chrome "Failed to fetch dynamically imported module" — and the member got
 * the crash screen (and Sentry an error) on their next click.
 *
 * Instead: reload once, which loads the new version. If it fails again within
 * RELOAD_WINDOW_MS it's a real problem (offline, a broken deploy), so the
 * error goes through as before — no reload loop. The marker is a timestamp in
 * sessionStorage: this tab only, no personal data.
 */

const KEY = 'su-chunk-reload';
const RELOAD_WINDOW_MS = 30000;

const CHUNK_ERROR = new RegExp([
  'Importing a module script failed', // Safari
  'Failed to fetch dynamically imported module', // Chrome, Edge
  'error loading dynamically imported module', // Firefox
  'Unable to preload CSS', // Vite's CSS preload
  'Loading (CSS )?chunk [^ ]+ failed',
  "is not a valid JavaScript MIME type", // the old file's URL served the app's HTML
].join('|'), 'i');

/** Is this the "the page file is gone" error? */
export const isChunkLoadError = (err) => CHUNK_ERROR.test(String(err?.message ?? err ?? ''));

const session = () => {
  try { return window.sessionStorage; } catch { return null; }
};

/**
 * Reload to pick up the new version, unless this tab just did. Returns true
 * when a reload was started.
 */
export function reloadForNewVersion({ storage = session(), now = Date.now(), reload = () => window.location.reload() } = {}) {
  const last = Number(storage?.getItem(KEY));
  if (last && now - last < RELOAD_WINDOW_MS) return false;
  try { storage?.setItem(KEY, String(now)); } catch { /* private mode: still reload once */ }
  reload();
  return true;
}

/** React.lazy for a page: a missing old file reloads the app instead of crashing it. */
export const lazyPage = (load) => lazy(() => load().catch((err) => {
  if (isChunkLoadError(err) && reloadForNewVersion()) return new Promise(() => {}); // the reload takes over
  throw err;
}));
