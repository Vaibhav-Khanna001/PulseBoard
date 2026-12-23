import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'pg';
import { share, Subject } from 'rxjs';
import { appRole } from '../app-role.js';
import { coalesce } from './coalesce.js';
import { EVENTS_CHANNEL, parseEvent } from './live-event.js';
import type { LiveEvent } from './live-event.js';

/**
 * Holds one dedicated connection that LISTENs for live events (NOTIFY needs a
 * session of its own, outside TypeORM's pool) and shares them with every open
 * /api/events stream. Reconnects with backoff; while it is down, browsers fall
 * back to polling, so nothing breaks.
 */
@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private readonly incoming = new Subject<LiveEvent>();
  /** One coalesced stream shared by all browsers. */
  readonly events$ = coalesce(this.incoming).pipe(share());
  private client: Client | null = null;
  private retryMs = 1000;
  private stopped = false;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    // Workers serve no browsers, so they have nothing to listen for.
    if (appRole() !== 'worker') void this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    this.incoming.complete();
    await this.client?.end().catch(() => undefined);
  }

  /** For tests and metrics: whether the LISTEN connection is up. */
  get listening(): boolean {
    return this.client !== null;
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const client = new Client({ connectionString: this.config.getOrThrow<string>('DATABASE_URL') });
    client.on('notification', (msg) => {
      const event = parseEvent(msg.payload);
      if (event) this.incoming.next(event);
    });
    client.on('error', (err) => this.logger.warn(`Live events connection error: ${err.message}`));
    client.on('end', () => {
      if (this.client !== client) return;
      this.client = null;
      this.retry();
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${EVENTS_CHANNEL}`);
      this.client = client;
      this.retryMs = 1000;
    } catch (err) {
      this.logger.warn(`Live events unavailable (${String(err)}); browsers will poll`);
      await client.end().catch(() => undefined);
      this.retry();
    }
  }

  private retry(): void {
    if (this.stopped) return;
    const delay = this.retryMs;
    this.retryMs = Math.min(delay * 2, 30_000);
    setTimeout(() => void this.connect(), delay).unref();
  }
}
