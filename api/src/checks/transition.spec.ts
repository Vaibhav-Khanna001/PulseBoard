import { evaluateTransition } from './transition.js';
import type { TransitionInput } from './transition.js';

const monitor = (overrides: Partial<TransitionInput> = {}): TransitionInput => ({
  status: 'UP',
  consecutiveFailures: 0,
  consecutiveSlow: 0,
  failureThreshold: 2,
  ...overrides,
});

describe('evaluateTransition', () => {
  it('keeps an UP monitor UP on success', () => {
    expect(evaluateTransition(monitor(), true)).toEqual({
      status: 'UP',
      consecutiveFailures: 0,
      consecutiveSlow: 0,
      incident: 'NONE',
    });
  });

  it('moves a PENDING monitor to UP on its first success', () => {
    expect(evaluateTransition(monitor({ status: 'PENDING' }), true)).toEqual({
      status: 'UP',
      consecutiveFailures: 0,
      consecutiveSlow: 0,
      incident: 'NONE',
    });
  });

  it('keeps the current status for a failure under the threshold', () => {
    expect(evaluateTransition(monitor({ failureThreshold: 3 }), false)).toEqual({
      status: 'UP',
      consecutiveFailures: 1,
      consecutiveSlow: 0,
      incident: 'NONE',
    });
  });

  it('goes DOWN and opens an incident when the threshold is reached', () => {
    expect(evaluateTransition(monitor({ consecutiveFailures: 1 }), false)).toEqual({
      status: 'DOWN',
      consecutiveFailures: 2,
      consecutiveSlow: 0,
      incident: 'OPEN',
    });
  });

  it('goes DOWN on the first failure when the threshold is 1', () => {
    expect(evaluateTransition(monitor({ failureThreshold: 1 }), false)).toEqual({
      status: 'DOWN',
      consecutiveFailures: 1,
      consecutiveSlow: 0,
      incident: 'OPEN',
    });
  });

  it('opens an incident from PENDING too (a monitor that was never up)', () => {
    expect(
      evaluateTransition(monitor({ status: 'PENDING', consecutiveFailures: 1 }), false),
    ).toEqual({
      status: 'DOWN',
      consecutiveFailures: 2,
      consecutiveSlow: 0,
      incident: 'OPEN',
    });
  });

  it('does not open a second incident while already DOWN', () => {
    expect(evaluateTransition(monitor({ status: 'DOWN', consecutiveFailures: 5 }), false)).toEqual({
      status: 'DOWN',
      consecutiveFailures: 6,
      consecutiveSlow: 0,
      incident: 'NONE',
    });
  });

  it('recovers to UP and resolves the incident on success after DOWN', () => {
    expect(evaluateTransition(monitor({ status: 'DOWN', consecutiveFailures: 4 }), true)).toEqual({
      status: 'UP',
      consecutiveFailures: 0,
      consecutiveSlow: 0,
      incident: 'RESOLVE',
    });
  });

  it.each([true, false])('never changes a PAUSED monitor (check succeeded: %s)', (isUp) => {
    const paused = monitor({ status: 'PAUSED', consecutiveFailures: 3 });
    expect(evaluateTransition(paused, isUp)).toEqual({
      status: 'PAUSED',
      consecutiveFailures: 3,
      consecutiveSlow: 0,
      incident: 'NONE',
    });
  });

  it.each([true, false])('never changes a monitor in maintenance (check succeeded: %s)', (isUp) => {
    // A check that was already running when the window started.
    const inMaintenance = monitor({ status: 'MAINTENANCE', consecutiveFailures: 1 });
    expect(evaluateTransition(inMaintenance, isUp)).toEqual({
      status: 'MAINTENANCE',
      consecutiveFailures: 1,
      consecutiveSlow: 0,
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

  describe('DEGRADED (slow but up)', () => {
    it('stays UP for slow checks under the threshold', () => {
      expect(evaluateTransition(monitor(), true, true)).toEqual({
        status: 'UP',
        consecutiveFailures: 0,
        consecutiveSlow: 1,
        incident: 'NONE',
      });
    });

    it('goes DEGRADED after failureThreshold slow checks in a row, without an incident', () => {
      expect(evaluateTransition(monitor({ consecutiveSlow: 1 }), true, true)).toEqual({
        status: 'DEGRADED',
        consecutiveFailures: 0,
        consecutiveSlow: 2,
        incident: 'NONE',
      });
    });

    it('returns to UP on one fast success', () => {
      expect(
        evaluateTransition(monitor({ status: 'DEGRADED', consecutiveSlow: 5 }), true, false),
      ).toMatchObject({ status: 'UP', consecutiveSlow: 0 });
    });

    it('stays DEGRADED through a failure under the threshold, keeping the slow count', () => {
      const failed = evaluateTransition(monitor({ status: 'DEGRADED', consecutiveSlow: 2 }), false);
      expect(failed).toMatchObject({
        status: 'DEGRADED',
        consecutiveFailures: 1,
        consecutiveSlow: 2,
      });
      expect(evaluateTransition({ ...monitor(), ...failed }, true, true)).toMatchObject({
        status: 'DEGRADED',
      });
    });

    it('goes DOWN from DEGRADED when failures reach the threshold', () => {
      expect(
        evaluateTransition(monitor({ status: 'DEGRADED', consecutiveFailures: 1 }), false),
      ).toMatchObject({ status: 'DOWN', incident: 'OPEN' });
    });

    it('resolves the incident on a slow recovery', () => {
      expect(
        evaluateTransition(monitor({ status: 'DOWN', consecutiveFailures: 3 }), true, true),
      ).toEqual({ status: 'UP', consecutiveFailures: 0, consecutiveSlow: 1, incident: 'RESOLVE' });
    });

    it('never changes a PAUSED monitor', () => {
      expect(evaluateTransition(monitor({ status: 'PAUSED' }), true, true)).toMatchObject({
        status: 'PAUSED',
        consecutiveSlow: 0,
      });
    });
  });
});
