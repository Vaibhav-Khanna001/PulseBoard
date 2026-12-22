import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { httpRequestDuration } from '../metrics/metrics.js';

const logger = new Logger('HTTP');
/** An incoming X-Request-Id is kept only if it is short and harmless to log. */
const SAFE_ID = /^[A-Za-z0-9._-]{1,64}$/;
/** Polled by Render's health check and by Prometheus: successful calls are not logged. */
const QUIET_PATHS = new Set(['/api/health', '/api/metrics']);

/**
 * Gives every request an ID (kept from X-Request-Id when the caller sent one,
 * e.g. a load balancer), returns it in the X-Request-Id response header, and
 * logs one structured line per request when the response finishes.
 */
export function requestLogging(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('x-request-id', requestId);
  const started = performance.now();

  res.on('finish', () => {
    const path = req.originalUrl.split('?')[0];
    // The route template (/api/monitors/:id), never the raw path, keeps label values bounded.
    const route = (req.route as { path?: string } | undefined)?.path ?? 'unmatched';
    httpRequestDuration.observe(
      { method: req.method, route, status: `${Math.floor(res.statusCode / 100)}xx` },
      (performance.now() - started) / 1000,
    );
    if (res.statusCode < 400 && QUIET_PATHS.has(path)) return;
    // The simulated services fail on purpose every few seconds; logging them is noise.
    if (path.startsWith('/api/demo/')) return;
    const fields = {
      requestId,
      method: req.method,
      path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - started),
    };
    const message = `${req.method} ${path} ${res.statusCode}`;
    if (res.statusCode >= 500) logger.error(message, fields);
    else logger.log(message, fields);
  });
  next();
}
