import { afterFailure, MAX_ATTEMPTS } from './outbox-policy.js';

describe('afterFailure', () => {
  it('backs off further after each transient failure', () => {
    const delays = [1, 2, 3, 4, 5].map((n) => afterFailure(n, true));
    expect(delays).toEqual([10, 30, 120, 600, 1800].map((s) => ({ retryInSeconds: s })));
  });

  it(`gives up after ${MAX_ATTEMPTS} attempts`, () => {
    expect(afterFailure(MAX_ATTEMPTS, true)).toEqual({ giveUp: true });
  });

  it('gives up at once on a permanent error', () => {
    expect(afterFailure(1, false)).toEqual({ giveUp: true });
  });
});
