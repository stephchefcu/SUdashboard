import { describe, it, expect } from 'vitest';
import { gettingStartedSteps } from './gettingStarted';

describe('gettingStartedSteps', () => {
  it('ticks itself off from real data', () => {
    const me = { id: 'me', avatar: 'x', birthDate: '2004-01-01' };
    const steps = gettingStartedSteps(me, {
      projects: [{ status: 'proposed', assignedMembers: ['me'] }, { status: 'todo', assignedMembers: ['x'] }],
      kudos: [{ from: 'me', to: 'x' }],
    });
    expect(steps.map((s) => [s.key, s.done])).toEqual([['profile', true], ['telegram', false], ['project', false], ['thanks', true]]);
    expect(gettingStartedSteps({ id: 'me', avatar: 'x' }, { projects: [{ status: 'in-progress', assignedMembers: ['me'] }] })
      .map((s) => s.done)).toEqual([false, false, true, false]);
  });
});
