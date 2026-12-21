import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitorsModule } from '../monitors/monitors.module.js';
import { CheckResult } from './check-result.entity.js';
import { CheckRunnerService } from './check-runner.service.js';
import { CheckerService } from './checker.service.js';
import { SchedulerService } from './scheduler.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CheckResult]), MonitorsModule],
  providers: [CheckerService, CheckRunnerService, SchedulerService],
  exports: [TypeOrmModule, CheckerService, CheckRunnerService],
})
export class ChecksModule {}
