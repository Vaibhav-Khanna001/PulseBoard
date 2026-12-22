import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BadgesController } from './badges.controller.js';
import { CheckRollup } from './check-rollup.entity.js';
import { RollupService } from './rollup.service.js';
import { StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';
import { StatusController } from './status.controller.js';

/** Depends only on the database connection, so any module can use it without import cycles. */
@Module({
  imports: [TypeOrmModule.forFeature([CheckRollup])],
  controllers: [StatsController, StatusController, BadgesController],
  providers: [StatsService, RollupService],
  exports: [StatsService],
})
export class StatsModule {}
