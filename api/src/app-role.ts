import type { NextFunction, Request, Response } from 'express';

/**
 * What this process does. `all` (the default) serves the REST API and runs the
 * background jobs, which suits one small instance. `api` serves HTTP only, and
 * `worker` runs the scheduler, alert dispatcher, roll-ups, retention and
 * maintenance sync, so check load never slows the API and each scales on its own.
 */
export const APP_ROLES = ['all', 'api', 'worker'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export function appRole(value = process.env.APP_ROLE): AppRole {
  const role = value?.trim() || 'all';
  if (!(APP_ROLES as readonly string[]).includes(role)) {
    throw new Error(`APP_ROLE must be one of ${APP_ROLES.join(', ')}; got "${role}"`);
  }
  return role as AppRole;
}

/** Whether this process runs the scheduled jobs. */
export const runsJobs = (role: AppRole = appRole()): boolean => role !== 'api';

/**
 * A worker still listens on its (unpublished) port, but only for its health check,
 * its own Prometheus metrics (check counters live in the worker), and the demo
 * endpoints that its demo monitors call on localhost.
 */
const WORKER_ROUTES = /^\/api\/(?:(?:health|metrics)\/?$|demo\/)/;

export function workerRoutesOnly(req: Request, res: Response, next: NextFunction): void {
  if (WORKER_ROUTES.test(req.path)) next();
  else
    res
      .status(404)
      .json({ statusCode: 404, message: 'This is a worker; the API is served elsewhere' });
}
