import type { MonitorsService } from '../monitors/monitors.service.js';
import type { CheckRunnerService } from './check-runner.service.js';
import { BATCH_SIZE, MAX_IN_FLIGHT, SchedulerService } from './scheduler.service.js';

/** A check we finish by hand, to simulate slow endpoints. */
function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<null>((res, rej) => {
    resolve = () => res(null);
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('SchedulerService', () => {
  let claimDue: ReturnType<typeof vi.fn>;
  let runAndRecord: ReturnType<typeof vi.fn>;
  let scheduler: SchedulerService;
  let checks: Map<string, ReturnType<typeof deferred>>;

  beforeEach(() => {
    checks = new Map();
    claimDue = vi.fn();
    runAndRecord = vi.fn((id: string) => {
      const check = deferred();
      checks.set(id, check);
      return check.promise;
    });
    scheduler = new SchedulerService(
      { claimDue } as unknown as MonitorsService,
      { runAndRecord } as unknown as CheckRunnerService,
    );
  });

  it('returns without waiting for the checks it started', async () => {
    claimDue.mockResolvedValueOnce(['a', 'b']);

    await scheduler.tick(); // would hang here if the tick awaited the checks

    expect(runAndRecord).toHaveBeenCalledTimes(2);
    expect(claimDue).toHaveBeenCalledWith(BATCH_SIZE);
  });

  it('keeps checking other monitors while one endpoint is slow', async () => {
    claimDue.mockResolvedValueOnce(['slow']).mockResolvedValueOnce(['fast']);

    await scheduler.tick(); // 'slow' is still running...
    await scheduler.tick(); // ...and 'fast' is checked anyway

    expect(runAndRecord.mock.calls.map(([id]) => id)).toEqual(['slow', 'fast']);
  });

  it('never runs two checks of the same monitor at once', async () => {
    claimDue.mockResolvedValueOnce(['a']).mockResolvedValueOnce(['a']);

    await scheduler.tick();
    await scheduler.tick(); // 'a' is due again but its first check is still running

    expect(runAndRecord).toHaveBeenCalledTimes(1);
  });

  it('checks a monitor again once its previous check has finished', async () => {
    claimDue.mockResolvedValueOnce(['a']).mockResolvedValueOnce(['a']);

    await scheduler.tick();
    checks.get('a')?.resolve();
    await flush();
    await scheduler.tick();

    expect(runAndRecord).toHaveBeenCalledTimes(2);
  });

  it('logs a failed check instead of throwing, and frees its slot', async () => {
    claimDue.mockResolvedValueOnce(['a']).mockResolvedValueOnce(['a']);

    await scheduler.tick();
    checks.get('a')?.reject(new Error('db down'));
    await flush();
    await scheduler.tick();

    expect(runAndRecord).toHaveBeenCalledTimes(2);
  });

  it('survives a failed claim', async () => {
    claimDue.mockRejectedValueOnce(new Error('db down')).mockResolvedValueOnce(['a']);

    await expect(scheduler.tick()).resolves.toBeUndefined();
    await scheduler.tick();

    expect(runAndRecord).toHaveBeenCalledWith('a');
  });

  it('claims fewer monitors as running checks approach the limit', async () => {
    const running = Array.from({ length: MAX_IN_FLIGHT - 10 }, (_, i) => `m${i}`);
    claimDue.mockResolvedValueOnce(running).mockResolvedValueOnce([]);

    await scheduler.tick();
    await scheduler.tick();

    expect(claimDue).toHaveBeenLastCalledWith(10);
  });

  it('waits for running checks on shutdown', async () => {
    claimDue.mockResolvedValueOnce(['a']);
    await scheduler.tick();

    let finished = false;
    const shutdown = scheduler.onApplicationShutdown().then(() => (finished = true));
    await flush();
    expect(finished).toBe(false);

    checks.get('a')?.resolve();
    await shutdown;
    expect(finished).toBe(true);
  });
});
