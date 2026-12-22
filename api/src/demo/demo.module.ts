import { Module } from '@nestjs/common';
import { MonitorsModule } from '../monitors/monitors.module.js';
import { DemoHeartbeatService } from './demo-heartbeat.service.js';
import { DemoSeedService } from './demo-seed.service.js';
import { DemoController } from './demo.controller.js';

/** Loaded only when DEMO_MODE=true (see AppModule). */
@Module({
  imports: [MonitorsModule],
  controllers: [DemoController],
  providers: [DemoSeedService, DemoHeartbeatService],
})
export class DemoModule {}
