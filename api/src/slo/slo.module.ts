import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { SloAlertService } from './slo-alert.service.js';
import { SloController } from './slo.controller.js';
import { SloService } from './slo.service.js';

@Module({
  imports: [AlertsModule],
  controllers: [SloController],
  providers: [SloService, SloAlertService],
  exports: [SloService],
})
export class SloModule {}
