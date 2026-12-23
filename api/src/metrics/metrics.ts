import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

/**
 * Prometheus metrics, served at GET /api/metrics. Module-level singletons, like
 * prom-client's own default registry, so any code can record without injection.
 * Labels never include monitor names or URLs: private monitors stay private and
 * the number of time series stays fixed.
 */
export const registry = new Registry();
collectDefaultMetrics({ register: registry });

export const checksTotal = new Counter({
  name: 'pulseboard_checks_total',
  help: 'Checks run by this replica, by result',
  labelNames: ['result'] as const,
  registers: [registry],
});

export const checkDuration = new Histogram({
  name: 'pulseboard_check_duration_seconds',
  help: 'Time for one check to get a response (or fail)',
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30],
  registers: [registry],
});

export const alertDeliveries = new Counter({
  name: 'pulseboard_alert_deliveries_total',
  help: 'Alert delivery attempts, by result',
  labelNames: ['result'] as const,
  registers: [registry],
});

export const httpRequestDuration = new Histogram({
  name: 'pulseboard_http_request_duration_seconds',
  help: 'API request duration, by route template and status class',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [registry],
});

/** Set from the database at scrape time (MetricsController), so every replica reports the same. */
export const monitorsByStatus = new Gauge({
  name: 'pulseboard_monitors',
  help: 'Monitors by current status',
  labelNames: ['status'] as const,
  registers: [registry],
});

export const schedulerBacklog = new Gauge({
  name: 'pulseboard_scheduler_backlog_seconds',
  help: 'How long the most overdue active monitor has been waiting for its check',
  registers: [registry],
});

export const alertOutboxPending = new Gauge({
  name: 'pulseboard_alert_outbox_pending',
  help: 'Alerts waiting to be delivered, and the age of the oldest in seconds',
  labelNames: ['measure'] as const,
  registers: [registry],
});

export const sseClients = new Gauge({
  name: 'pulseboard_sse_clients',
  help: 'Browsers connected to /api/events on this replica',
  registers: [registry],
});
