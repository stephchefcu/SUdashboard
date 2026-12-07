import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * The "WELCOME" splash shown once when a member enters the workspace.
 *
 * Deliberately short and skippable: 32 people sign into this daily, and an
 * entrance flourish that delights on day one becomes an obstacle by day ten.
 * It auto-dismisses in ~3.1s total, any keypress cuts it short immediately, and
 * it never gates the page — it has no backdrop and is pointer-events:none, so
 * the login form underneath stays fully usable while it plays.
 *
 * Motion lives in index.css (.su-welcome*), which zeroes it all out under
 * prefers-reduced-motion; this component shortens its own timer to match.
 */

const WORD = 'WELCOME';
const LETTER_STAGGER_MS = 48;   // keep in step with the cascade in index.css
const HOLD_MS = 2600;           // wordmark on screen before the exit begins
const EXIT_MS = 500;            // must match .su-welcome.is-leaving duration
const REDUCED_HOLD_MS = 700;    // no motion to admire, so linger less
const REDUCED_EXIT_MS = 200;

/**
 * One splash per visit.
 *
 * Module scope, deliberately NOT sessionStorage: this resets on every full page
 * load, which is exactly "whenever someone visits the site". It also means the
 * splash can't fire twice in one visit — a logged-out visitor sees it on the
 * landing page, and signing in from there is an in-app route change, not a new
 * visit, so the workspace doesn't replay it.
 *
 * Claimed from an effect (never a render body or a useState initializer): in
 * dev StrictMode the double-invoke would consume the slot on the first call and
 * report "already shown" on the second, hiding the splash entirely.
 */
let welcomeShown = false;
// Co-located with the component on purpose: the latch and the splash are one
// concern, and splitting a six-line function into its own module to satisfy
// Fast Refresh would cost more clarity than it buys. Same exemption the
// DataContext file takes for its hooks.
// eslint-disable-next-line react-refresh/only-export-components
export function takeWelcomeSlot() {
  if (welcomeShown) return false;
  welcomeShown = true;
  return true;
}

export default function WelcomeOverlay({ name, onDone }) {
  const [leaving, setLeaving] = useState(false);
  // Guards against a keypress and the auto-timer both firing onDone.
  const finishedRef = useRef(false);
  const timersRef = useRef([]);

  const reduced = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Held in a ref so `dismiss` (and the timer effect below) don't depend on the
  // caller's callback identity. Callers pass an inline arrow, which is a new
  // function every render; depending on it directly would re-run the effect on
  // every parent render, clearing the pending auto-dismiss timer and starting a
  // fresh one. AdminPortal re-renders on every DataContext change and several
  // Firestore snapshots land in the first seconds after sign-in, so the splash
  // could keep having its countdown reset. Reasoned, not measured — the browser
  // pane throttles background timers to 1s, which makes wall-clock timing of
  // this unverifiable there.
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);

  const dismiss = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setLeaving(true);
    timersRef.current.push(
      setTimeout(() => onDoneRef.current && onDoneRef.current(), reduced ? REDUCED_EXIT_MS : EXIT_MS),
    );
  }, [reduced]);

  useEffect(() => {
    timersRef.current.push(setTimeout(dismiss, reduced ? REDUCED_HOLD_MS : HOLD_MS));

    const onKey = () => dismiss();
    document.addEventListener('keydown', onKey);

    const timers = timersRef.current;
    return () => {
      document.removeEventListener('keydown', onKey);
      timers.forEach(clearTimeout);
    };
  }, [dismiss, reduced]);

  // No click handler: the overlay is transparent and pointer-events:none, so it
  // must not sit between the visitor and the login form. Keypress still skips.
  return (
    <div
      className={`su-welcome${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={name ? `Welcome, ${name}` : 'Welcome'}
    >
      {/* aria-hidden: the accessible name on the wrapper already announces this,
          and letter-per-span markup reads as "W E L C O M E" to a screenreader. */}
      <div className="su-welcome-word" aria-hidden="true">
        {WORD.split('').map((ch, i) => (
          <span key={`${ch}-${i}`} style={{ animationDelay: `${i * LETTER_STAGGER_MS}ms` }}>
            {ch}
          </span>
        ))}
      </div>

      <div className="su-welcome-name">
        {name || 'Student Union'}
      </div>
    </div>
  );
}
