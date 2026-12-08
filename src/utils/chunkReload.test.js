import { describe, it, expect, vi } from 'vitest';
import { isChunkLoadError, reloadForNewVersion } from './chunkReload';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};

describe('isChunkLoadError', () => {
  it('knows every browser’s wording', () => {
    for (const msg of [
      'Importing a module script failed.',
      'Failed to fetch dynamically imported module: https://x/assets/Settings-abc.js',
      'error loading dynamically imported module: https://x/assets/Team-1.js',
      'Unable to preload CSS for /assets/index-9.css',
      "Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of \"text/html\". 'text/html' is not a valid JavaScript MIME type.",
    ]) expect(isChunkLoadError(new TypeError(msg))).toBe(true);
  });
  it('leaves other errors alone', () => {
    expect(isChunkLoadError(new TypeError('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe('reloadForNewVersion', () => {
  it('reloads once, then lets a second failure through', () => {
    const storage = memory();
    const reload = vi.fn();
    expect(reloadForNewVersion({ storage, now: 1000, reload })).toBe(true);
    expect(reloadForNewVersion({ storage, now: 5000, reload })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it('reloads again for a later deploy', () => {
    const storage = memory();
    const reload = vi.fn();
    reloadForNewVersion({ storage, now: 1000, reload });
    expect(reloadForNewVersion({ storage, now: 10 * 60 * 1000, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
