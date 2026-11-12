import { describe, it, expect } from 'vitest';
import { toneOf, priorityTone, toneStyle, statusLabel } from './tones';

describe('tones', () => {
  it('maps every status to one tone, whatever its spelling', () => {
    expect(toneOf('done')).toBe('success');
    expect(toneOf('In Progress')).toBe('info');
    expect(toneOf('in_progress')).toBe('info');
    expect(toneOf('proposed')).toBe('warning');
    expect(toneOf('cancelled')).toBe('danger');
    expect(toneOf('whatever')).toBe('neutral');
    expect(toneOf(undefined)).toBe('neutral');
  });
  it('priorities', () => {
    expect(priorityTone('URGENT')).toBe('danger');
    expect(priorityTone('low')).toBe('neutral');
  });
  it('styles come from CSS variables only', () => {
    expect(toneStyle('success')).toEqual({ color: 'var(--success)', bg: 'var(--success-bg)', border: 'var(--success-border)', solid: 'var(--success-solid)' });
    expect(toneStyle('nope').color).toBe('var(--neutral)');
  });
  it('labels', () => {
    expect(statusLabel('in-progress')).toBe('In progress');
    expect(statusLabel('')).toBe('');
  });
});
