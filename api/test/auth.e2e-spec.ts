// Accounts and roles end to end: the real app with ADMIN_PASSWORD set, called over HTTP.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AuthService, DEFAULT_ADMIN_EMAIL } from '../src/auth/auth.service.js';
import { hashPassword } from '../src/auth/password.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import type { Role } from '../src/users/roles.js';
import { User } from '../src/users/user.entity.js';

const PREFIX = 'auth-e2e-';
const PASSWORD = 'correct horse battery staple';

describe('Accounts and roles (HTTP end to end)', () => {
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
    const db = app.get(DataSource);
    await db.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    await db.getRepository(User).delete({ email: Like(`${PREFIX}%`) });
    await app.close();
    process.env.ADMIN_PASSWORD = previous ?? '';
  });

  const newMonitor = () => ({ name: `${PREFIX}${Date.now()}`, url: 'https://example.com' });
  const users = () => app.get(DataSource).getRepository(User);
  const login = async (body: object) =>
    `Bearer ${((await request(http).post('/api/auth/login').send(body).expect(200)).body as { token: string }).token}`;
  /** A user with this role, created directly in the database, and their auth header. */
  const userWith = async (role: Role) => {
    const email = `${PREFIX}${role.toLowerCase()}-${Date.now()}@example.com`;
    const user = await users().save({
      email,
      name: role,
      role,
      passwordHash: await hashPassword(PASSWORD),
    });
    return { user, auth: await login({ email, password: PASSWORD }) };
  };

  it('creates the owner from ADMIN_PASSWORD and keeps reads public', async () => {
    await request(http).get('/api/auth').expect(200, { required: true });
    const owner = await users().findOneByOrFail({ email: DEFAULT_ADMIN_EMAIL });
    expect(owner.role).toBe('OWNER');
    await request(http).get('/api/monitors').expect(200);
    await request(http).get('/api/status').expect(200);
  });

  it('logs in by email, or by password alone as the owner', async () => {
    const byEmail = await login({ email: DEFAULT_ADMIN_EMAIL.toUpperCase(), password: PASSWORD });
    const me = await request(http).get('/api/auth/me').set('authorization', byEmail).expect(200);
    expect(me.body).toMatchObject({ email: DEFAULT_ADMIN_EMAIL, role: 'OWNER' });
    const byPassword = await login({ password: PASSWORD });
    await request(http).get('/api/auth/me').set('authorization', byPassword).expect(200);
    await request(http).get('/api/auth/me').expect(401);
  });

  it('refuses wrong credentials, malformed bodies and bad tokens', async () => {
    const wrong = await request(http)
      .post('/api/auth/login')
      .send({ email: DEFAULT_ADMIN_EMAIL, password: 'nope' })
      .expect(401);
    expect(wrong.body).toMatchObject({ message: 'Wrong email or password' });
    await request(http)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD })
      .expect(401);
    await request(http).post('/api/auth/login').send({}).expect(400);
    await request(http)
      .post('/api/auth/login')
      .send({ email: 'not an email', password: 'x' })
      .expect(400);

    const res = await request(http).post('/api/monitors').send(newMonitor()).expect(401);
    expect(res.body).toMatchObject({ message: 'Log in to make changes' });
    const token = (await login({ password: PASSWORD })).slice('Bearer '.length);
    const [id, expiry, signature] = token.split('.');
    for (const bad of [
      `${id}.${Number(expiry) + 1}.${signature}`,
      `${id}.${expiry}`,
      'garbage',
      `x.${expiry}.${signature}`,
    ]) {
      await request(http)
        .post('/api/monitors')
        .set('authorization', `Bearer ${bad}`)
        .send(newMonitor())
        .expect(401);
    }
  });

  it('expires tokens after 12 hours', async () => {
    const auth = app.get(AuthService);
    const { token } = await auth.login(undefined, PASSWORD);
    await expect(auth.authenticate(token)).resolves.toMatchObject({ role: 'OWNER' });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 12 * 60 * 60 * 1000 });
    try {
      await expect(auth.authenticate(token)).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets viewers read internal pages but not change anything', async () => {
    const { auth } = await userWith('VIEWER');
    await request(http).get('/api/channels').expect(401);
    await request(http).get('/api/channels').set('authorization', auth).expect(200);
    const res = await request(http)
      .post('/api/monitors')
      .set('authorization', auth)
      .send(newMonitor())
      .expect(403);
    expect(res.body).toMatchObject({ message: 'This needs the editor role or higher' });
  });

  it('lets editors make every kind of change', async () => {
    const { auth } = await userWith('EDITOR');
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

  it('revokes tokens when the user is removed or changes password', async () => {
    const editor = await userWith('EDITOR');
    await request(http).get('/api/auth/me').set('authorization', editor.auth).expect(200);
    await users().update(editor.user.id, { passwordHash: await hashPassword('a new password') });
    await request(http).get('/api/auth/me').set('authorization', editor.auth).expect(401);

    const viewer = await userWith('VIEWER');
    await users().delete(viewer.user.id);
    await request(http).get('/api/auth/me').set('authorization', viewer.auth).expect(401);
  });

  it('locks one account for 15 minutes after 10 failures, without locking others', async () => {
    const { user } = await userWith('VIEWER');
    for (let i = 0; i < 10; i++) {
      await request(http)
        .post('/api/auth/login')
        .send({ email: user.email, password: 'wrong' })
        .expect(401);
    }
    await request(http)
      .post('/api/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(429);
    await login({ password: PASSWORD });
  });

  it('restores the owner from the environment (break glass)', async () => {
    const owner = await users().findOneByOrFail({ email: DEFAULT_ADMIN_EMAIL });
    await users().update(owner.id, { role: 'VIEWER', passwordHash: await hashPassword('lost') });
    await app.get(AuthService).ensureOwner();
    await expect(users().findOneByOrFail({ id: owner.id })).resolves.toMatchObject({
      role: 'OWNER',
    });
    await login({ password: PASSWORD });
  });

  it('keeps the heartbeat ping URL for editors, while the ping itself needs no login', async () => {
    const auth = await login({ password: PASSWORD });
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
    await request(http).post(path).expect(200); // the cron job has no token
    await request(http).delete(`/api/monitors/${id}`).set('authorization', auth).expect(204);
  });
});
