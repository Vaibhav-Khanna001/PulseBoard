// Admin auth end to end: the real app with ADMIN_PASSWORD set, called over HTTP.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { Monitor } from '../src/monitors/monitor.entity.js';

const PREFIX = 'auth-e2e-';
const PASSWORD = 'correct horse battery staple';

describe('Admin auth (HTTP end to end)', () => {
  let app: INestApplication<App>;
  let http: App;
  let previous: string | undefined;

  beforeAll(async () => {
    previous = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_PASSWORD = PASSWORD;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    http = app.getHttpServer();
  });

  afterAll(async () => {
    await app
      .get(DataSource)
      .getRepository(Monitor)
      .delete({ name: Like(`${PREFIX}%`) });
    await app.close();
    process.env.ADMIN_PASSWORD = previous ?? '';
  });

  const newMonitor = () => ({ name: `${PREFIX}${Date.now()}`, url: 'https://example.com' });

  it('reports that auth is required', async () => {
    await request(http).get('/api/auth').expect(200, { required: true });
  });

  it('keeps reads public', async () => {
    await request(http).get('/api/monitors').expect(200);
    await request(http).get('/api/status').expect(200);
    await request(http).get('/api/health').expect(200);
  });

  it('rejects changes without a valid token', async () => {
    const res = await request(http).post('/api/monitors').send(newMonitor()).expect(401);
    expect(res.body).toMatchObject({ message: 'Log in as admin to make changes' });
    await request(http)
      .post('/api/monitors')
      .set('authorization', 'Bearer 9999999999999.forged')
      .send(newMonitor())
      .expect(401);
  });

  it('rejects a wrong password and validates the body', async () => {
    await request(http).post('/api/auth/login').send({ password: 'nope' }).expect(401);
    await request(http).post('/api/auth/login').send({}).expect(400);
  });

  it('allows every kind of change with a token from login', async () => {
    const login = await request(http)
      .post('/api/auth/login')
      .send({ password: PASSWORD })
      .expect(200);
    const auth = `Bearer ${(login.body as { token: string }).token}`;

    const created = await request(http)
      .post('/api/monitors')
      .set('authorization', auth)
      .send(newMonitor())
      .expect(201);
    const id = (created.body as { id: string }).id;
    await request(http)
      .patch(`/api/monitors/${id}`)
      .set('authorization', auth)
      .send({ isActive: false })
      .expect(200);
    await request(http).patch(`/api/monitors/${id}`).send({ isActive: true }).expect(401);
    await request(http).delete(`/api/monitors/${id}`).set('authorization', auth).expect(204);
  });

  it('keeps the heartbeat ping URL for admins, while the ping itself needs no login', async () => {
    const login = await request(http)
      .post('/api/auth/login')
      .send({ password: PASSWORD })
      .expect(200);
    const auth = `Bearer ${(login.body as { token: string }).token}`;
    const created = await request(http)
      .post('/api/monitors')
      .set('authorization', auth)
      .send({ ...newMonitor(), type: 'HEARTBEAT' })
      .expect(201);
    const id = (created.body as { id: string }).id;

    await request(http).get(`/api/monitors/${id}/heartbeat`).expect(401);
    const hb = await request(http)
      .get(`/api/monitors/${id}/heartbeat`)
      .set('authorization', auth)
      .expect(200);
    const { path } = hb.body as { path: string };
    await request(http).post(path).expect(200); // the cron job has no admin token
    await request(http).delete(`/api/monitors/${id}`).set('authorization', auth).expect(204);
  });
});
