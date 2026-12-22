import { Injectable, Logger } from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { setTimeout as sleep } from 'node:timers/promises';
import { describeFetchError } from '../checks/checker.service.js';
import { privateAddressOf } from '../checks/url-guard.js';
import { alertDeliveries } from '../metrics/metrics.js';
import { buildPayload } from './alert-message.js';
import type { AlertEvent, ChannelType } from './alert-message.js';

/** What a delivery needs from a notification channel. */
export interface DeliveryTarget {
  type: ChannelType;
  /** The webhook URL. */
  target: string;
}

export interface DeliveryResult {
  delivered: boolean;
  channel: ChannelType;
  /** HTTP status of the last attempt; null if no response arrived. */
  statusCode: number | null;
  error: string | null;
  attempts: number;
}

interface AttemptResult {
  delivered: boolean;
  statusCode: number | null;
  error: string | null;
  /** Worth trying again: network errors, timeouts, 429 and 5xx. */
  retryable: boolean;
}

/**
 * Sends alerts to notification channels.
 *
 * Delivery is at-least-once within one process: transient failures (network
 * errors, timeouts, 429, 5xx) are retried with backoff, while other 4xx answers
 * (a deleted or malformed webhook) fail fast. Alerts are sent in the background,
 * so a slow webhook never delays checks, and shutdown waits for any still in flight.
 */
@Injectable()
export class AlertsService implements OnApplicationShutdown {
  private readonly logger = new Logger(AlertsService.name);
  private readonly inFlight = new Set<Promise<void>>();

  /** Wait before each retry; three attempts in all. Tests shorten these. */
  retryDelaysMs = [1_000, 4_000];
  timeoutMs = 5_000;
  /** BLOCK_PRIVATE_URLS=true: refuse webhooks on private addresses (public deployments). */
  blockPrivateAddresses: boolean;

  constructor(private readonly config: ConfigService) {
    this.blockPrivateAddresses = config.get<string>('BLOCK_PRIVATE_URLS') === 'true';
  }

  /** Link to the monitor's page, when PUBLIC_URL says where PulseBoard is served. */
  linkFor(monitorId: string): string | null {
    const base = this.config.get<string>('PUBLIC_URL')?.trim();
    return base ? `${base.replace(/\/+$/, '')}/monitors/${monitorId}` : null;
  }

  /** Sends one alert, retrying transient failures, and reports the outcome. Never throws. */
  async deliver(to: DeliveryTarget, event: AlertEvent): Promise<DeliveryResult> {
    const channel = to.type;
    const body = JSON.stringify(buildPayload(channel, event));
    const maxAttempts = this.retryDelaysMs.length + 1;

    let attempts = 0;
    let last: AttemptResult;
    do {
      if (attempts > 0) await sleep(this.retryDelaysMs[attempts - 1]);
      attempts++;
      last = await this.post(to.target, body);
    } while (!last.delivered && last.retryable && attempts < maxAttempts);

    const { delivered, statusCode, error } = last;
    alertDeliveries.inc({ result: delivered ? 'delivered' : 'failed' });
    return { delivered, channel, statusCode, error, attempts };
  }

  /** Queues an alert without waiting for it; the result is logged. */
  notify(to: DeliveryTarget, event: AlertEvent): void {
    const task = this.deliver(to, event)
      .then((r) => {
        const what = `${event.type} alert for "${event.monitor.name}" (${r.channel})`;
        if (r.delivered) {
          this.logger.log(`Delivered ${what} after ${r.attempts} attempt(s)`);
        } else {
          this.logger.warn(
            `Failed to deliver ${what} after ${r.attempts} attempt(s): ${r.error}`,
          );
        }
      })
      .finally(() => this.inFlight.delete(task));
    this.inFlight.add(task);
  }

  /** Resolves once every queued alert has been delivered or has given up. */
  async drain(): Promise<void> {
    await Promise.allSettled(this.inFlight);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.drain();
  }

  private async post(url: string, body: string): Promise<AttemptResult> {
    try {
      const blocked = this.blockPrivateAddresses ? await privateAddressOf(url) : null;
      if (blocked) {
        return {
          delivered: false,
          statusCode: null,
          error: `Blocked: ${blocked} is a private address`,
          retryable: false,
        };
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'PulseBoard/1.0 (alerts)',
        },
        body,
        // Webhooks answer directly; a redirect is treated as a failure, not followed.
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      await res.body?.cancel();
      if (res.ok) {
        return {
          delivered: true,
          statusCode: res.status,
          error: null,
          retryable: false,
        };
      }
      return {
        delivered: false,
        statusCode: res.status,
        error: `HTTP ${res.status}`,
        retryable: res.status === 429 || res.status >= 500,
      };
    } catch (err) {
      return {
        delivered: false,
        statusCode: null,
        error: describeFetchError(err, this.timeoutMs),
        retryable: true,
      };
    }
  }
}
