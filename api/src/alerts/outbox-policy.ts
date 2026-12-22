/** Attempts per alert before it is marked failed. */
export const MAX_ATTEMPTS = 6;

/** Wait before attempt n + 1, in seconds: about 43 minutes in all before giving up. */
const BACKOFF_SECONDS = [10, 30, 120, 600, 1800];

/** How long a claimed row stays out of other dispatchers' reach; far above the send timeout. */
export const LEASE_SECONDS = 60;

/**
 * What to do after a failed attempt: retry after a delay, or give up. Permanent
 * errors (a 4xx other than 429, a blocked address) give up at once.
 */
export function afterFailure(
  attempts: number,
  retryable: boolean,
): { retryInSeconds: number } | { giveUp: true } {
  if (!retryable || attempts >= MAX_ATTEMPTS) return { giveUp: true };
  return { retryInSeconds: BACKOFF_SECONDS[Math.min(attempts, BACKOFF_SECONDS.length) - 1] };
}
