import type { ConfigService } from '@nestjs/config';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { DataSourceOptions } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { migrations } from './migrations/index.js';

/** Any constant works; it only has to be the same in every replica. */
const MIGRATION_LOCK_KEY = 7_302_026;

/** TypeORM options shared by the app and the database integration tests. */
export function typeOrmOptions(config: ConfigService): TypeOrmModuleOptions {
  return {
    type: 'postgres',
    url: config.getOrThrow<string>('DATABASE_URL'),
    // camelCase in TypeScript, snake_case in PostgreSQL.
    namingStrategy: new SnakeNamingStrategy(),
    autoLoadEntities: true,
    // The schema comes only from migrations (src/migrations), run by createDataSource.
    synchronize: false,
    migrations,
  };
}

/**
 * Connects, then runs pending migrations while holding a PostgreSQL advisory lock,
 * so replicas that start together apply each migration exactly once.
 * Pass it as TypeOrmModule's dataSourceFactory.
 */
export async function createDataSource(options?: DataSourceOptions): Promise<DataSource> {
  if (!options) throw new Error('TypeORM options are required');
  const dataSource = await new DataSource(options).initialize();
  const lock = dataSource.createQueryRunner();
  await lock.connect();
  try {
    await lock.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await dataSource.runMigrations({ transaction: 'each' });
  } finally {
    await lock.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    await lock.release();
  }
  return dataSource;
}
