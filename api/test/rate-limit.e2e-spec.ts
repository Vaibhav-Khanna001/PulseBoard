// Rate limiting and security headers, on the real app with a tiny limit.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

describe('Rate limits and security headers', () => {
  let app: INestApplication<App>;
  let http: App;

  beforeAll(async () => {
    process.env.RATE_LIMIT_PER_MINUTE = '3';
    process.env.ADMIN_PASSWORD = '';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    http = app.getHttpServer();
  });

  afterAll(async () => {
    delete process.env.RATE_LIMIT_PER_MINUTE;
    await app.close();
  });

  it('answers 429 once a client goes over the limit, per client IP', async () => {
    const as = (ip: string) => request(http).get('/api/status').set('x-forwarded-for', ip);
    for (let i = 0; i < 3; i++) await as('203.0.113.7').expect(200);
    const limited = await as('203.0.113.7').expect(429);
    expect(limited.headers['retry-after']).toBeDefined();
    await as('203.0.113.8').expect(200); // another client is unaffected
  });

  it('never rate-limits the health check', async () => {
    for (let i = 0; i < 5; i++) {
      await request(http).get('/api/health').set('x-forwarded-for', '203.0.113.9').expect(200);
    }
  });

  it('sends standard security headers', async () => {
    const res = await request(http).get('/api/health').expect(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
