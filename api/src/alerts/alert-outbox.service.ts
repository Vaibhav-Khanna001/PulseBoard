import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { AlertEventGroup } from '../channels/notification-channel.entity.js';
import type { AlertEvent } from './alert-message.js';
import { AlertsService } from './alerts.service.js';
import type { DeliveryTarget } from './alerts.service.js';
import { afterFailure, LEASE_SECONDS } from './outbox-policy.js';

/** Delivered and failed rows are kept this long, then deleted. */
export const OUTBOX_RETENTION_DAYS = 7;

interface ClaimedRow {
  id: string;
  channelId: string;
  event: AlertEvent & { startedAt: string; resolvedAt: string | null };
  attempts: number;
}

/**
 * Durable alert delivery: the transactional outbox pattern.
 *
 * enqueue() writes one row per subscribed channel inside the caller's
 * transaction, so an alert exists exactly when its change committed. The
 * dispatcher claims due rows with FOR UPDATE SKIP LOCKED (each row goes to one
 * replica) and pushes them a lease ahead, then sends them with no transaction
 * open. A crash mid-send leaves the lease to expire and the row is tried again:
 * delivery is at least once, and the X-PulseBoard-Delivery header carries the
 * row id so receivers can drop duplicates.
 */
@Injectable()
export class AlertOutboxService {
  private readonly logger = new Logger(AlertOutboxService.name);
  private running: Promise<number> | null = null;
  /** Set when asked to dispatch during a batch: rows committed since may not be in it. */
  private again = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly alerts: AlertsService,
  ) {}

  /** Queues an alert for each of the monitor's channels that subscribes to this group. */
  async enqueue(
    em: EntityManager,
    monitorId: string,
    group: AlertEventGroup,
    event: AlertEvent,
  ): Promise<number> {
    // An INSERT returns its rows (not [rows, count] as UPDATE does), so count them.
    const rows: { id: string }[] = await em.query(
      `INSERT INTO alert_outbox (channel_id, event)
       SELECT c.id, $3::jsonb
         FROM monitor_channels mc
         JOIN notification_channels c ON c.id = mc.channel_id
        WHERE mc.monitor_id = $1 AND $2 = ANY (c.events)
    RETURNING id`,
      [monitorId, group, JSON.stringify(event)],
    );
    return rows.length;
  }

  /** Sends due alerts now instead of at the next tick; call after the enqueuing commit. */
  kick(): void {
    void this.dispatchAndLog();
  }

  @Interval(5_000)
  async dispatchAndLog(): Promise<void> {
    try {
      await this.dispatch();
    } catch (err) {
      this.logger.error(`Alert dispatch failed: ${String(err)}`);
    }
  }

  /**
   * Sends due alerts and returns how many were attempted. One run at a time: a
   * call during a run makes it go round once more, then shares its result.
   */
  dispatch(limit = 50): Promise<number> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      let attempted = 0;
      do {
        this.again = false;
        attempted += await this.dispatchBatch(limit);
      } while (this.again);
      return attempted;
    })().finally(() => (this.running = null));
    return this.running;
  }

  private async dispatchBatch(limit: number): Promise<number> {
    const [rows] = (await this.dataSource.query(
      `UPDATE alert_outbox o
          SET attempts = o.attempts + 1,
              next_attempt_at = now() + make_interval(secs => $2)
        WHERE o.id IN (
              SELECT id FROM alert_outbox
               WHERE delivered_at IS NULL AND failed_at IS NULL AND next_attempt_at <= now()
               ORDER BY id
               LIMIT $1
               FOR UPDATE SKIP LOCKED)
    RETURNING o.id, o.channel_id AS "channelId", o.event, o.attempts`,
      [limit, LEASE_SECONDS],
    )) as [ClaimedRow[], number];
    if (rows.length === 0) return 0;

    const channels: (DeliveryTarget & { id: string })[] = await this.dataSource.query(
      `SELECT id, type, target, signing_secret AS "signingSecret"
         FROM notification_channels WHERE id = ANY ($1)`,
      [[...new Set(rows.map((r) => r.channelId))]],
    );
    const byId = new Map(channels.map((c) => [c.id, c]));

    await Promise.all(
      rows.map(async (row) => {
        const channel = byId.get(row.channelId);
        if (!channel) return; // deleted since: its rows go with it (ON DELETE CASCADE)
        const event: AlertEvent = {
          ...row.event,
          startedAt: new Date(row.event.startedAt),
          resolvedAt: row.event.resolvedAt ? new Date(row.event.resolvedAt) : null,
        };
        const r = await this.alerts.attempt(channel, event, row.id);
        await this.record(row, r);
      }),
    );
    return rows.length;
  }

  private async record(
    row: ClaimedRow,
    r: { delivered: boolean; statusCode: number | null; error: string | null; retryable: boolean },
  ): Promise<void> {
    const what = `${row.event.type} alert ${row.id} for "${row.event.monitor.name}"`;
    if (r.delivered) {
      await this.dataSource.query(
        `UPDATE alert_outbox SET delivered_at = now(), status_code = $2, last_error = NULL
          WHERE id = $1`,
        [row.id, r.statusCode],
      );
      this.logger.log(`Delivered ${what} on attempt ${row.attempts}`);
      return;
    }
    const next = afterFailure(row.attempts, r.retryable);
    if ('giveUp' in next) {
      await this.dataSource.query(
        `UPDATE alert_outbox SET failed_at = now(), status_code = $2, last_error = $3 WHERE id = $1`,
        [row.id, r.statusCode, r.error],
      );
      this.logger.warn(`Gave up on ${what} after ${row.attempts} attempt(s): ${r.error}`);
    } else {
      await this.dataSource.query(
        `UPDATE alert_outbox
            SET next_attempt_at = now() + make_interval(secs => $4), status_code = $2, last_error = $3
          WHERE id = $1`,
        [row.id, r.statusCode, r.error, next.retryInSeconds],
      );
    }
  }

  @Interval(60 * 60 * 1000)
  async purgeAndLog(): Promise<void> {
    try {
      const count = await this.purge();
      if (count > 0) this.logger.log(`Deleted ${count} finished alert outbox rows`);
    } catch (err) {
      this.logger.error(`Alert outbox cleanup failed: ${String(err)}`);
    }
  }

  /** Deletes finished rows after OUTBOX_RETENTION_DAYS; pending ones are always kept. */
  async purge(): Promise<number> {
    const [, count] = (await this.dataSource.query(
      `DELETE FROM alert_outbox
        WHERE coalesce(delivered_at, failed_at) < now() - make_interval(days => $1)`,
      [OUTBOX_RETENTION_DAYS],
    )) as [unknown, number];
    return count;
  }
}
