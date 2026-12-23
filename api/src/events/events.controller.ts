import { Controller, Sse } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { defer, finalize, interval, map, merge, of } from 'rxjs';
import type { Observable } from 'rxjs';
import { sseClients } from '../metrics/metrics.js';
import { EventsService } from './events.service.js';

/** Proxies drop idle connections (nginx after 60 s by default); a ping keeps the stream open. */
export const HEARTBEAT_MS = 20_000;

@ApiTags('events')
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  /**
   * Server-Sent Events. `ready` first, then `check` events (status changes at
   * once, other checks at most once a second) and a `ping` every 20 s. Public,
   * like every read: events carry only what GET /monitors already shows.
   */
  @Sse()
  @ApiOkResponse({ description: 'text/event-stream of ready, check and ping events' })
  stream(): Observable<MessageEvent> {
    return defer(() => {
      sseClients.inc();
      return merge(
        of<MessageEvent>({ type: 'ready', data: {}, retry: 5000 }),
        this.events.events$.pipe(map((e): MessageEvent => ({ type: e.type, data: e }))),
        interval(HEARTBEAT_MS).pipe(map((): MessageEvent => ({ type: 'ping', data: {} }))),
      ).pipe(finalize(() => sseClients.dec()));
    });
  }
}
