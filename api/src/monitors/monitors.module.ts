import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationChannel } from '../channels/notification-channel.entity.js';
import { StatsModule } from '../stats/stats.module.js';
import { Monitor } from './monitor.entity.js';
import { HeartbeatController } from './heartbeat.controller.js';
import { MonitorsController } from './monitors.controller.js';
import { MonitorsService } from './monitors.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Monitor, NotificationChannel]), StatsModule],
  controllers: [MonitorsController, HeartbeatController],
  providers: [MonitorsService],
  exports: [TypeOrmModule, MonitorsService],
})
export class MonitorsModule {}
