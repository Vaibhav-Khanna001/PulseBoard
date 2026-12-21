import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ChecksModule } from './checks/checks.module.js';
import { typeOrmOptions } from './database.config.js';
import { DemoModule } from './demo/demo.module.js';
import { HealthModule } from './health/health.module.js';
import { IncidentsModule } from './incidents/incidents.module.js';
import { MonitorsModule } from './monitors/monitors.module.js';
import { StatsModule } from './stats/stats.module.js';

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
    StatsModule,
    HealthModule,

    // Simulated services and seed data, only when DEMO_MODE=true.
    ConditionalModule.registerWhen(DemoModule, (env) => env.DEMO_MODE === 'true'),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
