import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IncidentsModule } from '../incidents/incidents.module.js';
import { BadgesController } from './badges.controller.js';
import { CheckRollup } from './check-rollup.entity.js';
import { RollupService } from './rollup.service.js';
import { StatsController } from './stats.controller.js';
import { StatsService } from './stats.service.js';
import { StatusController } from './status.controller.js';

/** Depends only on the database and IncidentsModule, so other modules can use it without cycles. */
@Module({
  imports: [TypeOrmModule.forFeature([CheckRollup]), IncidentsModule],
  controllers: [StatsController, StatusController, BadgesController],
  providers: [StatsService, RollupService],
  exports: [StatsService],
})
export class StatsModule {}
