import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IncidentUpdate } from './incident-update.entity.js';
import { Incident } from './incident.entity.js';
import { IncidentsController } from './incidents.controller.js';
import { IncidentsService } from './incidents.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Incident, IncidentUpdate])],
  controllers: [IncidentsController],
  providers: [IncidentsService],
  exports: [TypeOrmModule, IncidentsService],
})
export class IncidentsModule {}
