import { Module } from '@nestjs/common';
import { StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';
import { StatusController } from './status.controller.js';

/** Depends only on the database connection, so any module can use it without import cycles. */
@Module({
  controllers: [StatsController, StatusController],
  providers: [StatsService],
  exports: [StatsService],
})
export class StatsModule {}
