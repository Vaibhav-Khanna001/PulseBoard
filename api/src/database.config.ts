import type { ConfigService } from '@nestjs/config';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

/** TypeORM options shared by the app and the database integration tests. */
export function typeOrmOptions(config: ConfigService): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    url: config.getOrThrow<string>('DATABASE_URL'),
    // camelCase in TypeScript, snake_case in PostgreSQL.
    namingStrategy: new SnakeNamingStrategy(),
    autoLoadEntities: true,
    // Schema sync keeps the first version simple; migrations are a planned upgrade.
    synchronize: config.get<string>('DB_SYNC') === 'true',
  };
}
