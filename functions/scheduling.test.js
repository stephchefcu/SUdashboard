// Unit tests for functions/scheduling.js. Run by `npm test`.
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

const require = createRequire(import.meta.url);
const { isLiveItem } = require('./scheduling.js');

describe('isLiveItem', () => {
  it('treats upcoming / active work as live', () => {
    for (const status of ['upcoming', 'todo', 'in-progress', 'done', 'published']) {
      expect(isLiveItem({ status })).toBe(true);
    }
  });
  it('treats a legacy item with no status as live', () => {
    expect(isLiveItem({ title: 'Old meeting' })).toBe(true);
  });
  it('excludes proposals and denied / cancelled / archived / completed items', () => {
    for (const status of ['proposed', 'denied', 'cancelled', 'archived', 'completed', 'Cancelled']) {
      expect(isLiveItem({ status })).toBe(false);
    }
  });
  it('tolerates junk input', () => {
    expect(isLiveItem(null)).toBe(true);
    expect(isLiveItem(undefined)).toBe(true);
  });
});
