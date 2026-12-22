// The demo seed completes the catalog in an existing database without duplicates.
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';
import { createDataSource, typeOrmOptions } from '../src/database.config.js';
import { demoCatalog } from '../src/demo/demo-catalog.js';
import { DemoSeedService } from '../src/demo/demo-seed.service.js';
import { Monitor } from '../src/monitors/monitor.entity.js';

describe('DemoSeedService (PostgreSQL)', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  const names = demoCatalog('').map((m) => m.name);

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../.env'] }),
        TypeOrmModule.forRootAsync({
          inject: [ConfigService],
          useFactory: typeOrmOptions,
          dataSourceFactory: createDataSource,
        }),
        TypeOrmModule.forFeature([Monitor]),
      ],
    }).compile();
    dataSource = moduleRef.get(DataSource);
  });

  afterAll(async () => {
    await dataSource.getRepository(Monitor).delete({ name: In(names) });
    await moduleRef.close();
  });

  it('adds only what is missing, fills in new settings, and is idempotent', async () => {
    const repo = dataSource.getRepository(Monitor);
    await repo.delete({ name: In(names) });
    // A v1 database: the old demo monitor exists, without a group.
    await repo.save(repo.create({ name: 'GitHub', url: 'https://github.com', groupName: null }));
    // An older demo monitor without a degraded threshold, and one whose owner chose another.
    await repo.save(repo.create({ name: 'Search API (demo)', url: 'http://localhost:3000/x' }));

    const seed = new DemoSeedService(dataSource, new ConfigService({ PORT: '3000' }));
    await seed.onApplicationBootstrap();
    expect(await repo.countBy({ name: In(names) })).toBe(names.length);
    expect(await repo.countBy({ name: 'GitHub' })).toBe(1);
    expect(await repo.findOneByOrFail({ name: 'GitHub' })).toMatchObject({
      groupName: 'Developer tools',
      sloTarget: 99.9,
    });
    expect(await repo.findOneByOrFail({ name: 'Search API (demo)' })).toMatchObject({
      degradedThresholdMs: 1000,
    });
    await repo.update({ name: 'Search API (demo)' }, { degradedThresholdMs: 2500 });
    const beat = await repo.findOneByOrFail({ type: 'HEARTBEAT', name: In(names) });
    expect(beat.heartbeatToken).toMatch(/^[A-Za-z0-9_-]{32}$/);

    await seed.onApplicationBootstrap();
    expect(await repo.countBy({ name: In(names) })).toBe(names.length);
    expect(await repo.findOneByOrFail({ name: 'Search API (demo)' })).toMatchObject({
      degradedThresholdMs: 2500, // a value someone set is never overwritten
    });
  });
});
