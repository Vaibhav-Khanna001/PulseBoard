import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationChannel } from '../channels/notification-channel.entity.js';
import { AlertOutbox } from './alert-outbox.entity.js';
import { AlertOutboxService } from './alert-outbox.service.js';
import { AlertsService } from './alerts.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([AlertOutbox, NotificationChannel])],
  providers: [AlertsService, AlertOutboxService],
  exports: [AlertsService, AlertOutboxService],
})
export class AlertsModule {}
