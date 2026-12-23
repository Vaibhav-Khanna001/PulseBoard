// The audit log end to end: real changes over HTTP, then GET /api/audit.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource, Like } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { DEFAULT_ADMIN_EMAIL } from '../src/auth/auth.service.js';
import { Monitor } from '../src/monitors/monitor.entity.js';
import { User } from '../src/users/user.entity.js';

const PREFIX = 'audit-e2e-';
const PASSWORD = 'audit admin password';

interface Event {
  id: string;
  action: string;
  actorEmail: string | null;
  actorName: string | null;
  targetId: string | null;
  targetName: string | null;
  detail: string | null;
}

describe('Audit log (HTTP end to end)', () => {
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
    const res = await request(http)
      .post('/api/auth/login')
      .send({ password: PASSWORD })
      .expect(200);
    owner = `Bearer ${(res.body as { token: string }).token}`;
  });

  afterAll(async () => {
    const db = app.get(DataSource);
    await db.getRepository(Monitor).delete({ name: Like(`${PREFIX}%`) });
    await db.getRepository(User).delete({ email: Like(`${PREFIX}%`) });
    await app.close();
    process.env.ADMIN_PASSWORD = previous ?? '';
  });

  /** Events newer than `afterId`, oldest first. */
  async function eventsSince(afterId: string) {
    const res = await request(http)
      .get('/api/audit?limit=100')
      .set('authorization', owner)
      .expect(200);
    return (res.body as Event[]).filter((e) => BigInt(e.id) > BigInt(afterId)).reverse();
  }
  async function lastId() {
    const res = await request(http)
      .get('/api/audit?limit=1')
      .set('authorization', owner)
      .expect(200);
    return (res.body as Event[])[0]?.id ?? '0';
  }

  it('records who created, paused, resumed, edited and deleted a monitor, by name', async () => {
    const start = await lastId();
    const name = `${PREFIX}${Date.now()}`;
    const created = await request(http)
      .post('/api/monitors')
      .set('authorization', owner)
      .send({ name, url: 'https://example.com' })
      .expect(201);
    const id = (created.body as { id: string }).id;
    const patch = (body: object) =>
      request(http).patch(`/api/monitors/${id}`).set('authorization', owner).send(body).expect(200);
    await patch({ isActive: false });
    await patch({ isActive: true });
    await patch({ name: `${name} renamed` });
    await request(http).delete(`/api/monitors/${id}`).set('authorization', owner).expect(204);

    const events = await eventsSince(start);
    expect(events.map((e) => e.action)).toEqual([
      'monitor.created',
      'monitor.paused',
      'monitor.resumed',
      'monitor.updated',
      'monitor.deleted',
    ]);
    expect(events.every((e) => e.targetId === id && e.actorEmail === DEFAULT_ADMIN_EMAIL)).toBe(
      true,
    );
    // The deleted monitor's name was read before it was gone.
    expect(events.at(-1)).toMatchObject({ targetName: `${name} renamed`, actorName: 'Admin' });
  });

  it('records nothing for a change that failed', async () => {
    const start = await lastId();
    await request(http)
      .post('/api/monitors')
      .set('authorization', owner)
      .send({ name: 'x' })
      .expect(400);
    await request(http)
      .delete('/api/monitors/00000000-0000-4000-8000-000000000000')
      .set('authorization', owner)
      .expect(404);
    await request(http)
      .post('/api/monitors')
      .send({ name: 'x', url: 'https://example.com' })
      .expect(401);
    expect(await eventsSince(start)).toEqual([]);
  });

  it('follows a teammate from invite to removal, without secrets', async () => {
    const start = await lastId();
    const email = `${PREFIX}${Date.now()}@example.com`;
    const invite = await request(http)
      .post('/api/invites')
      .set('authorization', owner)
      .send({ email, role: 'VIEWER' })
      .expect(201);
    const { token } = invite.body as { token: string };
    const joined = await request(http)
      .post(`/api/invites/${token}/accept`)
      .send({ name: 'Vera', password: 'a long enough password' })
      .expect(201);
    const userId = (joined.body as { user: { id: string } }).user.id;
    await request(http)
      .patch(`/api/users/${userId}`)
      .set('authorization', owner)
      .send({ role: 'EDITOR' })
      .expect(200);
    await request(http).delete(`/api/users/${userId}`).set('authorization', owner).expect(204);

    const events = await eventsSince(start);
    expect(events).toMatchObject([
      {
        action: 'invite.created',
        targetName: email,
        detail: 'VIEWER',
        actorEmail: DEFAULT_ADMIN_EMAIL,
      },
      { action: 'invite.accepted', targetId: userId, targetName: 'Vera', actorEmail: email },
      { action: 'user.role_changed', targetName: 'Vera', detail: 'EDITOR' },
      { action: 'user.removed', targetName: 'Vera' },
    ]);
    expect(JSON.stringify(events)).not.toContain(token);
    expect(JSON.stringify(events)).not.toContain('a long enough password');
  });

  it('is for the team only, and pages newest first', async () => {
    await request(http).get('/api/audit').expect(401);
    const first = await request(http)
      .get('/api/audit?limit=2')
      .set('authorization', owner)
      .expect(200);
    const page = first.body as Event[];
    expect(page).toHaveLength(2);
    expect(BigInt(page[0].id) > BigInt(page[1].id)).toBe(true);
    const next = await request(http)
      .get(`/api/audit?limit=2&before=${page[1].id}`)
      .set('authorization', owner)
      .expect(200);
    expect((next.body as Event[]).every((e) => BigInt(e.id) < BigInt(page[1].id))).toBe(true);
    await request(http).get('/api/audit?before=1;drop').set('authorization', owner).expect(400);
    await request(http).get('/api/audit?limit=1000').set('authorization', owner).expect(400);
  });
});
