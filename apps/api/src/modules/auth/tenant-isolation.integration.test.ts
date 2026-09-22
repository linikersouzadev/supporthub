import { assertTestDatabaseUrl, createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AppConfig } from '../../config/env.js';
import { buildApp } from '../../app/build-app.js';
import { hashPassword } from './password.service.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) assertTestDatabaseUrl(testDatabaseUrl);
const describeIntegration = testDatabaseUrl ? describe : describe.skip;

describeIntegration('Prompt 02 tenant isolation', () => {
  const db = createDatabaseClient(testDatabaseUrl!);
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const emails = {
    adminA: `admin-a-${suffix}@example.test`,
    adminB: `admin-b-${suffix}@example.test`,
    memberA: `member-a-${suffix}@example.test`,
    memberB: `member-b-${suffix}@example.test`,
  };
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceAId = '';
  let workspaceBId = '';
  let adminAId = '';
  let memberBId = '';

  const config: AppConfig = {
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: 3333,
    LOG_LEVEL: 'silent',
    BODY_LIMIT: 1024 * 1024,
    WEB_ORIGIN: 'http://localhost:5173',
    APP_URL: 'http://localhost:5173',
    DATABASE_URL: testDatabaseUrl!,
    SESSION_COOKIE_NAME: 'supporthub_session',
    SESSION_TTL_HOURS: 168,
    INVITATION_TTL_HOURS: 72,
    LOGIN_RATE_LIMIT_MAX: 50,
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: 60,
  };

  beforeAll(async () => {
    const passwordHash = await hashPassword('integration-pass-123');
    const workspaceA = await db.workspace.create({
      data: { name: `Workspace A ${suffix}`, slug: `workspace-a-${suffix}` },
    });
    const workspaceB = await db.workspace.create({
      data: { name: `Workspace B ${suffix}`, slug: `workspace-b-${suffix}` },
    });
    workspaceAId = workspaceA.id;
    workspaceBId = workspaceB.id;

    const [adminA, adminB, memberA, memberB] = await Promise.all([
      db.user.create({ data: { name: 'Admin A', email: emails.adminA, passwordHash } }),
      db.user.create({ data: { name: 'Admin B', email: emails.adminB, passwordHash } }),
      db.user.create({ data: { name: 'Member A', email: emails.memberA, passwordHash } }),
      db.user.create({ data: { name: 'Member B', email: emails.memberB, passwordHash } }),
    ]);
    adminAId = adminA.id;
    memberBId = memberB.id;

    await db.workspaceMembership.createMany({
      data: [
        { userId: adminA.id, workspaceId: workspaceA.id, role: 'ADMIN', status: 'ACTIVE' },
        { userId: memberA.id, workspaceId: workspaceA.id, role: 'SUPPORT', status: 'ACTIVE' },
        { userId: adminB.id, workspaceId: workspaceB.id, role: 'ADMIN', status: 'ACTIVE' },
        { userId: memberB.id, workspaceId: workspaceB.id, role: 'SUPPORT', status: 'ACTIVE' },
      ],
    });

    await db.auditLog.create({
      data: {
        workspaceId: workspaceB.id,
        actorUserId: adminB.id,
        action: 'WORKSPACE_UPDATED',
        entityType: 'Workspace',
        entityId: workspaceB.id,
      },
    });

    app = await buildApp({
      config,
      databaseClient: db,
      database: { check: async () => undefined },
    });
  });

  afterAll(async () => {
    if (app) await app.close();
    const users = await db.user.findMany({
      where: { email: { in: Object.values(emails) } },
      select: { id: true },
    });
    const userIds = users.map((user) => user.id);
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { workspaceId: { in: [workspaceAId, workspaceBId] } },
          { actorUserId: { in: userIds } },
        ],
      },
    });
    await db.session.deleteMany({ where: { userId: { in: userIds } } });
    await db.workspaceInvitation.deleteMany({
      where: { workspaceId: { in: [workspaceAId, workspaceBId] } },
    });
    await db.workspaceMembership.deleteMany({
      where: { workspaceId: { in: [workspaceAId, workspaceBId] } },
    });
    await db.workspace.deleteMany({ where: { id: { in: [workspaceAId, workspaceBId] } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await disconnectDatabase(db);
  });

  async function login(email: string): Promise<string> {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { origin: config.WEB_ORIGIN },
      payload: { email, password: 'integration-pass-123' },
    });
    expect(response.statusCode).toBe(200);
    const cookie = response.headers['set-cookie'];
    expect(cookie).toBeTruthy();
    return Array.isArray(cookie) ? cookie[0]! : cookie!;
  }

  it('prevents Workspace A admin from crossing into Workspace B even with valid IDs', async () => {
    const cookie = await login(emails.adminA);

    const members = await app.inject({ method: 'GET', url: '/users', headers: { cookie } });
    expect(members.statusCode).toBe(200);
    expect(members.body).toContain(emails.memberA);
    expect(members.body).not.toContain(emails.memberB);

    const switchWorkspace = await app.inject({
      method: 'POST',
      url: '/auth/select-workspace',
      headers: { cookie, origin: config.WEB_ORIGIN },
      payload: { workspaceId: workspaceBId },
    });
    expect(switchWorkspace.statusCode).toBe(403);

    const changeRole = await app.inject({
      method: 'PATCH',
      url: `/users/${memberBId}/role`,
      headers: { cookie, origin: config.WEB_ORIGIN },
      payload: { role: 'MANAGER' },
    });
    expect(changeRole.statusCode).toBe(404);

    const disable = await app.inject({
      method: 'POST',
      url: `/users/${memberBId}/disable`,
      headers: { cookie, origin: config.WEB_ORIGIN },
    });
    expect(disable.statusCode).toBe(404);

    const audit = await app.inject({ method: 'GET', url: '/audit-logs', headers: { cookie } });
    expect(audit.statusCode).toBe(200);
    const auditBody = audit.json<{ items: Array<{ workspaceId: string | null }> }>();
    expect(auditBody.items.every((item) => item.workspaceId === workspaceAId)).toBe(true);

    const lastAdmin = await app.inject({
      method: 'PATCH',
      url: `/users/${adminAId}/role`,
      headers: { cookie, origin: config.WEB_ORIGIN },
      payload: { role: 'SUPPORT' },
    });
    expect(lastAdmin.statusCode).toBe(409);
    expect(lastAdmin.json().error.code).toBe('LAST_ADMIN_REQUIRED');
  });
});
