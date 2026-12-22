// Integration test against the real PostgreSQL: old check results are deleted, recent ones kept.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Like } from 'typeorm';
import { ChecksModule } from '../src/checks/checks.module.js';
import { RetentionService } from '../src/checks/retention.service.js';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { Monitor } from '../src/monitors/monitor.entity.js';

const PREFIX = 'retention-test-';

describe('RetentionService (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),
        TypeOrmModule.forRootAsync({
          inject: [ConfigService],
          useFactory: typeOrmOptions,
          dataSourceFactory: createDataSource,
        }),
        ChecksModule,
      ],
    }).compile();
    dataSource = moduleRef.get(DataSource);
  });

  afterAll(async () => {
    await dataSource.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    await moduleRef.close();
  });

  it('deletes check results older than 30 days and keeps the rest', async () => {
    const monitor = await dataSource
      .getRepository(Monitor)
      .save({ name: `${PREFIX}${Date.now()}`, url: 'https://example.com' });
    for (const age of ['31 days', '29 days', '1 minute']) {
      await dataSource.query(
        `INSERT INTO check_results (monitor_id, checked_at, is_up) VALUES ($1, now() - $2::interval, true)`,
        [monitor.id, age],
      );
    }

    expect(await moduleRef.get(RetentionService).purge()).toBeGreaterThanOrEqual(1);

    const [{ kept }] = (await dataSource.query(
      'SELECT count(*)::int AS kept FROM check_results WHERE monitor_id = $1',
      [monitor.id],
    )) as [{ kept: number }];
    expect(kept).toBe(2);
  });
});
