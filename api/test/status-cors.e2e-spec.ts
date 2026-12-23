import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/** Other sites (e.g. the owner's portfolio) may read the public status feed, and nothing else. */
describe('STATUS_ALLOWED_ORIGINS', () => {
  let app: INestApplication;
  let base: string;

  beforeAll(async () => {
    process.env.STATUS_ALLOWED_ORIGINS = 'https://portfolio.example, https://other.example';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
  });

  afterAll(async () => {
    await app.close();
    delete process.env.STATUS_ALLOWED_ORIGINS;
  });

  const corsFor = async (path: string, origin: string) => {
    const res = await fetch(`${base}${path}`, { headers: { origin } });
    return { allow: res.headers.get('access-control-allow-origin'), vary: res.headers.get('vary') };
  };

  it('lets each listed origin read GET /api/status', async () => {
    expect(await corsFor('/status', 'https://portfolio.example')).toMatchObject({ allow: 'https://portfolio.example' });
    expect(await corsFor('/status', 'https://other.example')).toMatchObject({ allow: 'https://other.example' });
    expect((await corsFor('/status', 'https://portfolio.example')).vary).toMatch(/Origin/i);
  });

  it('gives an unlisted origin no CORS header', async () => {
    expect((await corsFor('/status', 'https://evil.example')).allow).toBeNull();
  });

  it('opens nothing but the status feed itself', async () => {
    expect((await corsFor('/status/incidents', 'https://portfolio.example')).allow).toBeNull();
    expect((await corsFor('/monitors', 'https://portfolio.example')).allow).toBeNull();
  });
});
