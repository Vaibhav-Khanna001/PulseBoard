import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ChecksModule } from './checks/checks.module.js';
import { typeOrmOptions } from './database.config.js';
import { HealthModule } from './health/health.module.js';
import { IncidentsModule } from './incidents/incidents.module.js';
import { MonitorsModule } from './monitors/monitors.module.js';

@Module({
  imports: [
    // Reads api/.env first, then the repo-root .env shared with Docker Compose.
    // Real environment variables (set by Compose in Docker) always win.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),

    TypeOrmModule.forRootAsync({ inject: [ConfigService], useFactory: typeOrmOptions }),
    ScheduleModule.forRoot(),

    MonitorsModule,
    ChecksModule,
    IncidentsModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
