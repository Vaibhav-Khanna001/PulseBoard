import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { setTimeout as sleep } from 'node:timers/promises';
import { describeFetchError } from '../checks/checker.service.js';
import { privateAddressOf } from '../checks/url-guard.js';
import { alertDeliveries } from '../metrics/metrics.js';
import { randomUUID } from 'node:crypto';
import { buildPayload } from './alert-message.js';
import type { AlertEvent, ChannelType } from './alert-message.js';
import { signatureHeader } from './signature.js';

/** What a delivery needs from a notification channel. */
export interface DeliveryTarget {
  type: ChannelType;
  /** The webhook URL. */
  target: string;
  /** Plain webhooks: signs each request (X-PulseBoard-Signature). */
  signingSecret?: string | null;
}

export interface DeliveryResult {
  delivered: boolean;
  channel: ChannelType;
  /** HTTP status of the last attempt; null if no response arrived. */
  statusCode: number | null;
  error: string | null;
  attempts: number;
}

export interface AttemptResult {
  delivered: boolean;
  statusCode: number | null;
  error: string | null;
  /** Worth trying again: network errors, timeouts, 429 and 5xx. */
  retryable: boolean;
}

/**
 * Sends alerts to notification channels. Incident and SLO alerts reach it through
 * the outbox (AlertOutboxService), one attempt per call; the test button uses
 * deliver(), which retries transient failures in place so it can answer at once.
 * Transient means network errors, timeouts, 429 and 5xx; other 4xx answers (a
 * deleted or malformed webhook) fail fast.
 */
@Injectable()
export class AlertsService {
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
    const maxAttempts = this.retryDelaysMs.length + 1;
    let attempts = 0;
    let last: AttemptResult;
    do {
      if (attempts > 0) await sleep(this.retryDelaysMs[attempts - 1]);
      attempts++;
      last = await this.attempt(to, event);
    } while (!last.delivered && last.retryable && attempts < maxAttempts);

    const { delivered, statusCode, error } = last;
    return { delivered, channel: to.type, statusCode, error, attempts };
  }

  /**
   * One attempt at sending an alert. Never throws. `deliveryId` (the outbox row)
   * is the same on every retry of an alert, so a receiver can drop duplicates.
   */
  async attempt(
    to: DeliveryTarget,
    event: AlertEvent,
    deliveryId: string = randomUUID(),
  ): Promise<AttemptResult> {
    const body = JSON.stringify(buildPayload(to.type, event));
    const headers: Record<string, string> = {
      'x-pulseboard-event': event.type,
      'x-pulseboard-delivery': deliveryId,
    };
    if (to.signingSecret) {
      const now = Math.floor(Date.now() / 1000);
      headers['x-pulseboard-signature'] = signatureHeader(to.signingSecret, body, now);
    }
    const result = await this.post(to.target, body, headers);
    alertDeliveries.inc({ result: result.delivered ? 'delivered' : 'failed' });
    return result;
  }

  private async post(
    url: string,
    body: string,
    extraHeaders: Record<string, string>,
  ): Promise<AttemptResult> {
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
          ...extraHeaders,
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
