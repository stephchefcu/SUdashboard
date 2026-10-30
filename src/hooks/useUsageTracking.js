import { useEffect, useRef } from 'react';
import { createUsageMeter, pageKey, FLUSH_MS } from '../utils/usage';

const TICK_MS = 15 * 1000;

const deviceKind = () => {
  try {
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 768 ? 'mobile' : 'desktop';
  } catch {
    return 'desktop';
  }
};

/**
 * Measures how the signed-in member uses the dashboard (see utils/usage.js)
 * and writes it via `record(uid, date, day)` every few minutes and whenever
 * the tab is hidden. `pathname` is the current route.
 */
export default function useUsageTracking(uid, pathname, record) {
  const meterRef = useRef(null);
  const recordRef = useRef(record);
  recordRef.current = record;

  const enabled = !!record;
  useEffect(() => {
    if (!uid || !enabled) return undefined;
    const meter = createUsageMeter({ now: Date.now(), page: pageKey(window.location.pathname), device: deviceKind() });
    meterRef.current = meter;
    meter.view(pageKey(window.location.pathname), Date.now());

    const visible = () => document.visibilityState === 'visible';
    const flush = () => {
      meter.tick(Date.now(), visible());
      if (!meter.hasPending()) return;
      Object.entries(meter.drain()).forEach(([date, day]) => recordRef.current?.(uid, date, day));
    };
    const onInput = () => meter.interact(Date.now());
    const onVisibility = () => {
      if (visible()) { meter.tick(Date.now(), false); meter.interact(Date.now()); } // don't count the hidden gap
      else flush();
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel', 'mousemove'];
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    const tick = setInterval(() => meter.tick(Date.now(), visible()), TICK_MS);
    const flushTimer = setInterval(flush, FLUSH_MS);

    return () => {
      events.forEach((e) => window.removeEventListener(e, onInput, { capture: true }));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      clearInterval(tick);
      clearInterval(flushTimer);
      flush();
      meterRef.current = null;
    };
  }, [uid, enabled]);

  // Route changes: close the time on the old page, then count the new one.
  // Compared by page key (not "skip the first run"), so a re-mount — or React
  // StrictMode's double effects in development — never counts a view twice.
  useEffect(() => {
    const meter = meterRef.current;
    const key = pageKey(pathname);
    if (!meter || meter.page() === key) return;
    const now = Date.now();
    meter.tick(now, document.visibilityState === 'visible');
    meter.view(key, now);
  }, [pathname]);
}
