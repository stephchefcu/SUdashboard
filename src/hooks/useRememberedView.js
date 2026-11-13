import { useState, useCallback } from 'react';

const PREFIX = 'su-view:';

/** The remembered value for `key`, if it is still one of `allowed` (when given). */
export function readView(key, allowed) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw == null) return undefined;
    const v = JSON.parse(raw);
    if (Array.isArray(allowed) && !allowed.includes(v)) return undefined;
    return v;
  } catch {
    return undefined;
  }
}

/**
 * useState that remembers a page's view (a tab, scope or filter) in this
 * browser, so the page opens the way it was left. UI preferences only — never
 * personal data (CLAUDE.md: no PII in localStorage).
 *   key       e.g. 'projects:scope'
 *   initial   the default
 *   allowed   the valid values (a stale or edited value falls back to initial);
 *             omit for free values such as a branch name
 *   override  a value that wins on open (e.g. ?scope=all in the URL)
 */
export function useRememberedView(key, initial, allowed, override) {
  const [value, setValue] = useState(() => {
    if (override !== undefined && override !== null) return override;
    const v = readView(key, allowed);
    return v === undefined ? initial : v;
  });
  const set = useCallback((next) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? next(prev) : next;
      try { window.localStorage.setItem(PREFIX + key, JSON.stringify(v)); } catch { /* private mode */ }
      return v;
    });
  }, [key]);
  return [value, set];
}
