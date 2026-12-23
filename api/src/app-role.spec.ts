import type { NextFunction, Request, Response } from 'express';
import { appRole, runsJobs, workerRoutesOnly } from './app-role.js';

describe('appRole', () => {
  it('defaults to all and accepts each role', () => {
    expect(appRole(undefined)).toBe('all');
    expect(appRole(' ')).toBe('all');
    expect(appRole('api')).toBe('api');
    expect(appRole('worker')).toBe('worker');
  });

  it('refuses an unknown role instead of silently running everything', () => {
    expect(() => appRole('workers')).toThrow(
      'APP_ROLE must be one of all, api, worker; got "workers"',
    );
  });

  it('runs jobs everywhere except in the api role', () => {
    expect(runsJobs('all')).toBe(true);
    expect(runsJobs('worker')).toBe(true);
    expect(runsJobs('api')).toBe(false);
  });
});

describe('workerRoutesOnly', () => {
  const call = (path: string) => {
    const next = vi.fn();
    const status = vi.fn(() => ({ json: vi.fn() }));
    workerRoutesOnly({ path } as Request, { status } as unknown as Response, next as NextFunction);
    return {
      passed: next.mock.calls.length === 1,
      status: (status.mock.calls[0] as unknown[])?.[0],
    };
  };

  it('lets health, metrics and demo endpoints through', () => {
    for (const path of ['/api/health', '/api/metrics', '/api/demo/flaky', '/api/demo/ok']) {
      expect(call(path).passed).toBe(true);
    }
  });

  it('answers 404 for the REST API', () => {
    for (const path of ['/api/monitors', '/api/status', '/api/docs', '/api/healthz', '/api/demo']) {
      expect(call(path)).toEqual({ passed: false, status: 404 });
    }
  });
});
