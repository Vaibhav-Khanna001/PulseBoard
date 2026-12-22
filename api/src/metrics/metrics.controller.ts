import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { alertOutboxPending, monitorsByStatus, registry, schedulerBacklog } from './metrics.js';

interface MonitorCountRow {
  status: string;
  count: number;
}

@ApiTags('metrics')
@Controller('metrics')
export class MetricsController {
  constructor(private readonly dataSource: DataSource) {}

  /** Prometheus text format. Public like every read; it holds no names or URLs. */
  @Get()
  @Header('content-type', registry.contentType)
  @ApiOkResponse({ description: 'Prometheus metrics (text exposition format)' })
  async scrape(): Promise<string> {
    const [counts, [{ backlog }], [outbox]] = await Promise.all([
      this.dataSource.query<MonitorCountRow[]>(
        'SELECT status, count(*)::int AS count FROM monitors GROUP BY status',
      ),
      this.dataSource.query<{ backlog: number }[]>(
        `SELECT coalesce(extract(epoch FROM now() - min(next_check_at)), 0)::float AS backlog
           FROM monitors WHERE is_active AND next_check_at < now()`,
      ),
      this.dataSource.query<{ count: number; oldest: number }[]>(
        `SELECT count(*)::int AS count,
                coalesce(extract(epoch FROM now() - min(created_at)), 0)::float AS oldest
           FROM alert_outbox WHERE delivered_at IS NULL AND failed_at IS NULL`,
      ),
    ]);
    monitorsByStatus.reset();
    for (const { status, count } of counts) monitorsByStatus.set({ status }, count);
    schedulerBacklog.set(backlog);
    alertOutboxPending.set({ measure: 'count' }, outbox.count);
    alertOutboxPending.set({ measure: 'oldest_seconds' }, outbox.oldest);
    return registry.metrics();
  }
}
