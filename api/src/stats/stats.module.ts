import { Module } from '@nestjs/common';
import { StatsService } from './stats.service.js';

/** Depends only on the database connection, so any module can use it without import cycles. */
@Module({
  providers: [StatsService],
  exports: [StatsService],
})
export class StatsModule {}
