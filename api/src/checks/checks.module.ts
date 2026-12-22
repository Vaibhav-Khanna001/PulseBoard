import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlertsModule } from '../alerts/alerts.module.js';
import { MonitorsModule } from '../monitors/monitors.module.js';
import { CheckResult } from './check-result.entity.js';
import { CheckRunnerService } from './check-runner.service.js';
import { CheckerService } from './checker.service.js';
import { ChecksController } from './checks.controller.js';
import { RetentionService } from './retention.service.js';
import { SchedulerService } from './scheduler.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CheckResult]), MonitorsModule, AlertsModule],
  controllers: [ChecksController],
  providers: [CheckerService, CheckRunnerService, SchedulerService, RetentionService],
  exports: [TypeOrmModule, CheckerService, CheckRunnerService],
})
export class ChecksModule {}
