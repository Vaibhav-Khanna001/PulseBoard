import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { runsJobs } from './app-role.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ChannelsModule } from './channels/channels.module.js';
import { ChecksModule } from './checks/checks.module.js';
import { createDataSource, typeOrmOptions } from './database.config.js';
import { DemoModule } from './demo/demo.module.js';
import { EventsModule } from './events/events.module.js';
import { HealthModule } from './health/health.module.js';
import { IncidentsModule } from './incidents/incidents.module.js';
import { MaintenanceModule } from './maintenance/maintenance.module.js';
import { MetricsModule } from './metrics/metrics.module.js';
import { MonitorsModule } from './monitors/monitors.module.js';
import { SloModule } from './slo/slo.module.js';
import { StatsModule } from './stats/stats.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    // Reads api/.env first, then the repo-root .env shared with Docker Compose.
    // Real environment variables (set by Compose in Docker) always win.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: typeOrmOptions,
      dataSourceFactory: createDataSource,
    }),
    // Without the schedule module, @Interval methods never fire: that is the api role.
    // runsJobs() reads APP_ROLE after ConfigModule above has loaded the .env files.
    ...(runsJobs() ? [ScheduleModule.forRoot()] : []),
    // Per client IP, across all routes. shortcut: counts are kept in memory per replica,
    // so N replicas allow N times the limit; use shared storage (Redis) if that matters.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        { ttl: 60_000, limit: Number(config.get('RATE_LIMIT_PER_MINUTE') ?? 600) },
      ],
    }),

    MonitorsModule,
    ChecksModule,
    IncidentsModule,
    StatsModule,
    HealthModule,
    AuthModule,
    MetricsModule,
    SloModule,
    MaintenanceModule,
    ChannelsModule,
    EventsModule,
    UsersModule,
    AuditModule,

    // Simulated services and seed data, only when DEMO_MODE=true.
    ConditionalModule.registerWhen(DemoModule, (env) => env.DEMO_MODE === 'true'),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
