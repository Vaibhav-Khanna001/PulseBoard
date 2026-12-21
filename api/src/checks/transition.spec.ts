import { evaluateTransition } from './transition.js';
import type { TransitionInput } from './transition.js';

const monitor = (overrides: Partial<TransitionInput> = {}): TransitionInput => ({
  status: 'UP',
  consecutiveFailures: 0,
  failureThreshold: 2,
  ...overrides,
});

describe('evaluateTransition', () => {
  it('keeps an UP monitor UP on success', () => {
    expect(evaluateTransition(monitor(), true)).toEqual({
      status: 'UP',
      consecutiveFailures: 0,
      incident: 'NONE',
    });
  });

  it('moves a PENDING monitor to UP on its first success', () => {
    expect(evaluateTransition(monitor({ status: 'PENDING' }), true)).toEqual({
      status: 'UP',
      consecutiveFailures: 0,
      incident: 'NONE',
    });
  });

  it('keeps the current status for a failure under the threshold', () => {
    expect(evaluateTransition(monitor({ failureThreshold: 3 }), false)).toEqual({
      status: 'UP',
      consecutiveFailures: 1,
      incident: 'NONE',
    });
  });

  it('goes DOWN and opens an incident when the threshold is reached', () => {
    expect(evaluateTransition(monitor({ consecutiveFailures: 1 }), false)).toEqual({
      status: 'DOWN',
      consecutiveFailures: 2,
      incident: 'OPEN',
    });
  });

  it('goes DOWN on the first failure when the threshold is 1', () => {
    expect(evaluateTransition(monitor({ failureThreshold: 1 }), false)).toEqual({
      status: 'DOWN',
      consecutiveFailures: 1,
      incident: 'OPEN',
    });
  });

  it('opens an incident from PENDING too (a monitor that was never up)', () => {
    expect(
      evaluateTransition(monitor({ status: 'PENDING', consecutiveFailures: 1 }), false),
    ).toEqual({ status: 'DOWN', consecutiveFailures: 2, incident: 'OPEN' });
  });

  it('does not open a second incident while already DOWN', () => {
    expect(
      evaluateTransition(monitor({ status: 'DOWN', consecutiveFailures: 5 }), false),
    ).toEqual({ status: 'DOWN', consecutiveFailures: 6, incident: 'NONE' });
  });

  it('recovers to UP and resolves the incident on success after DOWN', () => {
    expect(
      evaluateTransition(monitor({ status: 'DOWN', consecutiveFailures: 4 }), true),
    ).toEqual({ status: 'UP', consecutiveFailures: 0, incident: 'RESOLVE' });
  });

  it.each([true, false])('never changes a PAUSED monitor (check succeeded: %s)', (isUp) => {
    const paused = monitor({ status: 'PAUSED', consecutiveFailures: 3 });
    expect(evaluateTransition(paused, isUp)).toEqual({
      status: 'PAUSED',
      consecutiveFailures: 3,
      incident: 'NONE',
    });
  });

  it('opens exactly one incident over a run of failures, then resolves it once', () => {
    let state = monitor();
    const actions: string[] = [];
    for (const isUp of [false, false, false, false, true, true]) {
      const next = evaluateTransition(state, isUp);
      actions.push(next.incident);
      state = { ...state, status: next.status, consecutiveFailures: next.consecutiveFailures };
    }
    expect(actions).toEqual(['NONE', 'OPEN', 'NONE', 'NONE', 'RESOLVE', 'NONE']);
  });
});
