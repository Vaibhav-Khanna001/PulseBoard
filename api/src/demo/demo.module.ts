import { Module } from '@nestjs/common';
import { DemoSeedService } from './demo-seed.service.js';
import { DemoController } from './demo.controller.js';

/** Loaded only when DEMO_MODE=true (see AppModule). */
@Module({
  controllers: [DemoController],
  providers: [DemoSeedService],
})
export class DemoModule {}
