// Team management end to end: invites, roles and removal over HTTP, with ADMIN_PASSWORD set.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { DEFAULT_ADMIN_EMAIL } from '../src/auth/auth.service.js';
import { Invite } from '../src/users/invite.entity.js';
import { User } from '../src/users/user.entity.js';

const PREFIX = 'team-e2e-';
const PASSWORD = 'team admin password';

describe('Team: invites, roles and removal (HTTP end to end)', () => {
  let app: INestApplication<App>;
  let http: App;
  let previous: string | undefined;
  let owner: string;

  beforeAll(async () => {
    previous = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_PASSWORD = PASSWORD;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    http = app.getHttpServer();
    owner = await login(DEFAULT_ADMIN_EMAIL, PASSWORD);
  });

  afterAll(async () => {
    const db = app.get(DataSource);
    await db.getRepository(Invite).delete({ email: Like(`${PREFIX}%`) });
    await db.getRepository(User).delete({ email: Like(`${PREFIX}%`) });
    await app.close();
    process.env.ADMIN_PASSWORD = previous ?? '';
  });

  async function login(email: string, password: string) {
    const res = await request(http).post('/api/auth/login').send({ email, password }).expect(200);
    return `Bearer ${(res.body as { token: string }).token}`;
  }
  const email = (who: string) => `${PREFIX}${who}-${Date.now()}@example.com`;
  async function invite(address: string, role: string, auth = owner) {
    const res = await request(http)
      .post('/api/invites')
      .set('authorization', auth)
      .send({ email: address, role })
      .expect(201);
    return res.body as { id: string; token: string; invitedBy: string };
  }
  async function join(address: string, role: string) {
    const { token } = await invite(address, role);
    const res = await request(http)
      .post(`/api/invites/${token}/accept`)
      .send({ name: 'New person', password: 'a long enough password' })
      .expect(201);
    const body = res.body as { token: string; user: { id: string; role: string } };
    return { id: body.user.id, auth: `Bearer ${body.token}`, role: body.user.role };
  }

  it('invites someone who joins with the invited role, once', async () => {
    const address = email('editor');
    const { token, invitedBy } = await invite(address.toUpperCase(), 'EDITOR');
    expect(invitedBy).toBe('Admin');
    expect(token).toMatch(/^[\w-]{43}$/);

    const pending = await request(http).get('/api/invites').set('authorization', owner).expect(200);
    const listed = (pending.body as { email: string; token?: string }[]).find(
      (i) => i.email === address,
    );
    expect(listed).toBeDefined();
    expect(listed).not.toHaveProperty('token');

    const preview = await request(http).get(`/api/invites/${token}`).expect(200);
    expect(preview.body).toMatchObject({ email: address, role: 'EDITOR' });
    await request(http)
      .post(`/api/invites/${token}/accept`)
      .send({ name: 'Ed', password: 'short' })
      .expect(400);
    const accepted = await request(http)
      .post(`/api/invites/${token}/accept`)
      .send({ name: 'Ed', password: 'a long enough password' })
      .expect(201);
    expect(accepted.body).toMatchObject({ user: { email: address, name: 'Ed', role: 'EDITOR' } });

    // Single use: the link is dead, and the account logs in with its own password.
    await request(http).get(`/api/invites/${token}`).expect(404);
    await request(http)
      .post(`/api/invites/${token}/accept`)
      .send({ name: 'Again', password: 'a long enough password' })
      .expect(404);
    await login(address, 'a long enough password');
  });

  it('accepts one link only once even when two people race for it', async () => {
    const { token } = await invite(email('race'), 'VIEWER');
    const attempt = () =>
      request(http)
        .post(`/api/invites/${token}/accept`)
        .send({ name: 'Racer', password: 'a long enough password' });
    const statuses = (await Promise.all([attempt(), attempt(), attempt()]))
      .map((r) => r.status)
      .sort((a, b) => a - b);
    expect(statuses).toEqual([201, 404, 404]);
  });

  it('refuses invites for existing accounts and from non-owners, and can revoke them', async () => {
    await request(http)
      .post('/api/invites')
      .set('authorization', owner)
      .send({ email: DEFAULT_ADMIN_EMAIL, role: 'VIEWER' })
      .expect(409);
    await request(http)
      .post('/api/invites')
      .set('authorization', owner)
      .send({ email: 'x@example.com', role: 'ADMIN' })
      .expect(400);

    const editor = await join(email('inviter'), 'EDITOR');
    await request(http)
      .post('/api/invites')
      .set('authorization', editor.auth)
      .send({ email: email('no'), role: 'VIEWER' })
      .expect(403);
    await request(http).get('/api/invites').set('authorization', editor.auth).expect(403);

    const revoked = await invite(email('revoked'), 'VIEWER');
    await request(http)
      .delete(`/api/invites/${revoked.id}`)
      .set('authorization', owner)
      .expect(204);
    await request(http).get(`/api/invites/${revoked.token}`).expect(404);
  });

  it('lets owners change roles, and viewers see the team but not change it', async () => {
    const person = await join(email('promoted'), 'VIEWER');
    const team = await request(http)
      .get('/api/users')
      .set('authorization', person.auth)
      .expect(200);
    expect(JSON.stringify(team.body)).not.toMatch(/password|scrypt/i);
    await request(http)
      .patch(`/api/users/${person.id}`)
      .set('authorization', person.auth)
      .send({ role: 'OWNER' })
      .expect(403);

    await request(http)
      .patch(`/api/users/${person.id}`)
      .set('authorization', owner)
      .send({ role: 'EDITOR' })
      .expect(200);
    // The role is read on every request, so the existing token can edit at once.
    const me = await request(http)
      .get('/api/auth/me')
      .set('authorization', person.auth)
      .expect(200);
    expect(me.body).toMatchObject({ role: 'EDITOR' });
  });

  it('never leaves the team without an owner, and removal ends sessions', async () => {
    const me = await request(http).get('/api/auth/me').set('authorization', owner).expect(200);
    const ownerId = (me.body as { id: string }).id;
    const res = await request(http)
      .patch(`/api/users/${ownerId}`)
      .set('authorization', owner)
      .send({ role: 'VIEWER' })
      .expect(409);
    expect(res.body).toMatchObject({ message: 'The team needs at least one owner' });
    await request(http).delete(`/api/users/${ownerId}`).set('authorization', owner).expect(409);

    const second = await join(email('owner2'), 'OWNER');
    await request(http).delete(`/api/users/${second.id}`).set('authorization', owner).expect(204);
    await request(http).get('/api/auth/me').set('authorization', second.auth).expect(401);
  });
});
