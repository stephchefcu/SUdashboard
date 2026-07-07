import { describe, it, expect } from 'vitest';
import { getInitials, formatDate, generateId } from './helpers';

describe('getInitials', () => {
  it('returns ?? for empty/nullish', () => {
    expect(getInitials('')).toBe('??');
    expect(getInitials(null)).toBe('??');
  });
  it('uses first two letters of a single name', () => {
    expect(getInitials('Zaid')).toBe('ZA');
  });
  it('uses first + last initials for a full name', () => {
    expect(getInitials('Test Member')).toBe('TM');
  });
  it('ignores extra whitespace', () => {
    expect(getInitials('  Behruz   Botirov ')).toBe('BB');
  });
});

describe('formatDate', () => {
  it('returns empty string for empty input', () => {
    expect(formatDate('')).toBe('');
  });
  it('passes through unparseable strings', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date');
  });
  it('formats a valid ISO date', () => {
    expect(formatDate('2026-07-07')).toMatch(/2026/);
  });
});

describe('generateId', () => {
  it('applies the given prefix', () => {
    expect(generateId('proj')).toMatch(/^proj-/);
  });
  it('produces distinct ids on successive calls', () => {
    expect(generateId('x')).not.toBe(generateId('x'));
  });
});
