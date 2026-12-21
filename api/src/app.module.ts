import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ChecksModule } from './checks/checks.module.js';
import { HealthModule } from './health/health.module.js';
import { IncidentsModule } from './incidents/incidents.module.js';
import { MonitorsModule } from './monitors/monitors.module.js';

@Module({
  imports: [
    // Reads api/.env first, then the repo-root .env shared with Docker Compose.
    // Real environment variables (set by Compose in Docker) always win.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.getOrThrow<string>('DATABASE_URL'),
        // camelCase in TypeScript, snake_case in PostgreSQL.
        namingStrategy: new SnakeNamingStrategy(),
        autoLoadEntities: true,
        // Schema sync keeps the first version simple; migrations are a planned upgrade.
        synchronize: config.get<string>('DB_SYNC') === 'true',
      }),
    }),

    MonitorsModule,
    ChecksModule,
    IncidentsModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
