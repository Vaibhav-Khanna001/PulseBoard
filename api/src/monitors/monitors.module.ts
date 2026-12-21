import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StatsModule } from '../stats/stats.module.js';
import { Monitor } from './monitor.entity.js';
import { MonitorsController } from './monitors.controller.js';
import { MonitorsService } from './monitors.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Monitor]), StatsModule],
  controllers: [MonitorsController],
  providers: [MonitorsService],
  exports: [TypeOrmModule, MonitorsService],
})
export class MonitorsModule {}
