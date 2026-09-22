import { assertTestDatabaseUrl, createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app/build-app.js';
import type { AppConfig } from '../../config/env.js';
import { hashPassword } from './password.service.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) assertTestDatabaseUrl(testDatabaseUrl);
const describeIntegration = testDatabaseUrl ? describe : describe.skip;

describeIntegration('Prompt 02 authentication, invitations and audit', () => {
  const db = createDatabaseClient(testDatabaseUrl!);
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const workspaceSlug = `identity-${suffix}`;
  const adminEmail = `identity-admin-${suffix}@example.test`;
  const supportEmail = `identity-support-${suffix}@example.test`;
  const password = 'integration-pass-123';
  let workspaceId = '';
  let adminId = '';
  let supportId = '';
  let app: Awaited<ReturnType<typeof buildApp>>;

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
    LOGIN_RATE_LIMIT_MAX: 100,
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: 60,
  };

  beforeAll(async () => {
    const passwordHash = await hashPassword(password);
    const workspace = await db.workspace.create({
      data: { name: `Identity Workspace ${suffix}`, slug: workspaceSlug },
    });
    workspaceId = workspace.id;
    const admin = await db.user.create({
      data: { name: 'Identity Admin', email: adminEmail, passwordHash },
    });
    const support = await db.user.create({
      data: { name: 'Identity Support', email: supportEmail, passwordHash },
    });
    adminId = admin.id;
    supportId = support.id;
    await db.workspaceMembership.createMany({
      data: [
        { userId: admin.id, workspaceId, role: 'ADMIN', status: 'ACTIVE' },
        { userId: support.id, workspaceId, role: 'SUPPORT', status: 'ACTIVE' },
      ],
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
      where: {
        OR: [
          { email: adminEmail },
          { email: supportEmail },
          { email: { endsWith: `-${suffix}@example.test` } },
        ],
      },
      select: { id: true },
    });
    const userIds = users.map((user) => user.id);
    await db.auditLog.deleteMany({
      where: { OR: [{ workspaceId }, { actorUserId: { in: userIds } }] },
    });
    await db.session.deleteMany({ where: { userId: { in: userIds } } });
    await db.workspaceInvitation.deleteMany({ where: { workspaceId } });
    await db.workspaceMembership.deleteMany({ where: { workspaceId } });
    await db.workspace.deleteMany({ where: { id: workspaceId } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await disconnectDatabase(db);
  });

  function originHeaders(cookie?: string) {
    return cookie
      ? { origin: config.WEB_ORIGIN, cookie }
      : { origin: config.WEB_ORIGIN };
  }

  async function login(email: string, loginPassword = password) {
    return app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: originHeaders(),
      payload: { email, password: loginPassword },
    });
  }

  function cookieFrom(response: Awaited<ReturnType<typeof app.inject>>): string {
    const header = response.headers['set-cookie'];
    expect(header).toBeTruthy();
    return Array.isArray(header) ? header[0]! : header!;
  }

  it('covers session lifecycle, generic credential errors and live membership role changes', async () => {
    const unknown = await login(`unknown-${suffix}@example.test`, 'wrong-pass-123');
    const wrong = await login(adminEmail, 'wrong-pass-123');
    expect(unknown.statusCode).toBe(401);
    expect(wrong.statusCode).toBe(401);
    expect(unknown.json().error.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.json().error.code).toBe('INVALID_CREDENTIALS');
    expect(unknown.json().error.message).toBe(wrong.json().error.message);

    const anonymousSession = await app.inject({ method: 'GET', url: '/auth/session' });
    expect(anonymousSession.statusCode).toBe(401);

    const supportLogin = await login(supportEmail);
    expect(supportLogin.statusCode).toBe(200);
    const supportCookie = cookieFrom(supportLogin);
    const rawCookieToken = decodeURIComponent(
      supportCookie.split(';')[0]!.slice(`${config.SESSION_COOKIE_NAME}=`.length),
    );
    const supportSession = await db.session.findFirstOrThrow({
      where: { userId: supportId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    expect(supportSession.tokenHash).not.toBe(rawCookieToken);
    expect(supportSession.tokenHash).toHaveLength(64);

    const sessionView = await app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: supportCookie },
    });
    expect(sessionView.statusCode).toBe(200);
    expect(sessionView.json().role).toBe('SUPPORT');

    const forbiddenRoleChange = await app.inject({
      method: 'PATCH',
      url: `/users/${adminId}/role`,
      headers: originHeaders(supportCookie),
      payload: { role: 'MANAGER' },
    });
    expect(forbiddenRoleChange.statusCode).toBe(403);

    const adminLogin = await login(adminEmail);
    const adminCookie = cookieFrom(adminLogin);
    const roleChange = await app.inject({
      method: 'PATCH',
      url: `/users/${supportId}/role`,
      headers: originHeaders(adminCookie),
      payload: { role: 'MANAGER' },
    });
    expect(roleChange.statusCode).toBe(200);

    const refreshedSession = await app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: supportCookie },
    });
    expect(refreshedSession.statusCode).toBe(200);
    expect(refreshedSession.json().role).toBe('MANAGER');

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: originHeaders(supportCookie),
    });
    expect(logout.statusCode).toBe(200);
    const afterLogout = await app.inject({
      method: 'GET',
      url: '/auth/session',
      headers: { cookie: supportCookie },
    });
    expect(afterLogout.statusCode).toBe(401);

    const idempotentLogout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: originHeaders(),
    });
    expect(idempotentLogout.statusCode).toBe(200);
  });

  it('rejects disabled accounts and disabled workspace access', async () => {
    await db.user.update({ where: { id: supportId }, data: { status: 'DISABLED' } });
    const disabledLogin = await login(supportEmail);
    expect(disabledLogin.statusCode).toBe(401);
    expect(disabledLogin.json().error.code).toBe('INVALID_CREDENTIALS');
    await db.user.update({ where: { id: supportId }, data: { status: 'ACTIVE' } });

    const activeLogin = await login(supportEmail);
    const cookie = cookieFrom(activeLogin);
    await db.workspaceMembership.update({
      where: { userId_workspaceId: { userId: supportId, workspaceId } },
      data: { status: 'DISABLED' },
    });
    const protectedWorkspace = await app.inject({
      method: 'GET',
      url: '/workspace',
      headers: { cookie },
    });
    expect(protectedWorkspace.statusCode).toBe(409);
    expect(protectedWorkspace.json().error.code).toBe('WORKSPACE_REQUIRED');
    await db.workspaceMembership.update({
      where: { userId_workspaceId: { userId: supportId, workspaceId } },
      data: { status: 'ACTIVE', role: 'SUPPORT' },
    });
  });

  it('covers invitation permissions, single use, revocation, expiry and secret-free audit', async () => {
    const adminCookie = cookieFrom(await login(adminEmail));
    const supportCookie = cookieFrom(await login(supportEmail));
    const invitedEmail = `invited-${suffix}@example.test`;

    const denied = await app.inject({
      method: 'POST',
      url: '/users/invitations',
      headers: originHeaders(supportCookie),
      payload: { email: `denied-${suffix}@example.test`, role: 'SUPPORT' },
    });
    expect(denied.statusCode).toBe(403);

    const created = await app.inject({
      method: 'POST',
      url: '/users/invitations',
      headers: originHeaders(adminCookie),
      payload: { email: invitedEmail, role: 'ANALYST' },
    });
    expect(created.statusCode).toBe(201);
    const createdBody = created.json<{
      invitation: { id: string };
      activationToken: string;
      activationUrl: string;
    }>();
    expect(createdBody.activationUrl).toContain('/activate?token=');
    const storedInvite = await db.workspaceInvitation.findUniqueOrThrow({
      where: { id: createdBody.invitation.id },
    });
    expect(storedInvite.tokenHash).not.toBe(createdBody.activationToken);
    expect(storedInvite.tokenHash).toHaveLength(64);

    const valid = await app.inject({
      method: 'POST',
      url: '/auth/invitations/validate',
      headers: originHeaders(),
      payload: { token: createdBody.activationToken },
    });
    expect(valid.statusCode).toBe(200);
    expect(valid.json().existingUser).toBe(false);

    const accepted = await app.inject({
      method: 'POST',
      url: '/auth/invitations/accept',
      headers: originHeaders(),
      payload: {
        token: createdBody.activationToken,
        name: 'Invited User',
        password: 'invited-pass-12345',
      },
    });
    expect(accepted.statusCode).toBe(200);
    const invitedUser = await db.user.findUniqueOrThrow({ where: { email: invitedEmail } });
    const invitedMembership = await db.workspaceMembership.findUniqueOrThrow({
      where: { userId_workspaceId: { userId: invitedUser.id, workspaceId } },
    });
    expect(invitedMembership.role).toBe('ANALYST');
    expect(invitedMembership.status).toBe('ACTIVE');

    const reuse = await app.inject({
      method: 'POST',
      url: '/auth/invitations/accept',
      headers: originHeaders(),
      payload: {
        token: createdBody.activationToken,
        name: 'Invited User',
        password: 'invited-pass-12345',
      },
    });
    expect(reuse.statusCode).toBe(409);
    expect(reuse.json().error.code).toBe('INVITATION_ALREADY_USED');

    const revokeCreated = await app.inject({
      method: 'POST',
      url: '/users/invitations',
      headers: originHeaders(adminCookie),
      payload: { email: `revoked-${suffix}@example.test`, role: 'SUPPORT' },
    });
    const revokeBody = revokeCreated.json<{
      invitation: { id: string };
      activationToken: string;
    }>();
    const revoke = await app.inject({
      method: 'POST',
      url: `/users/invitations/${revokeBody.invitation.id}/revoke`,
      headers: originHeaders(adminCookie),
    });
    expect(revoke.statusCode).toBe(200);
    const revokedValidation = await app.inject({
      method: 'POST',
      url: '/auth/invitations/validate',
      headers: originHeaders(),
      payload: { token: revokeBody.activationToken },
    });
    expect(revokedValidation.statusCode).toBe(400);
    expect(revokedValidation.json().error.code).toBe('INVITATION_INVALID');

    const expiredCreated = await app.inject({
      method: 'POST',
      url: '/users/invitations',
      headers: originHeaders(adminCookie),
      payload: { email: `expired-${suffix}@example.test`, role: 'SUPPORT' },
    });
    const expiredBody = expiredCreated.json<{
      invitation: { id: string };
      activationToken: string;
    }>();
    await db.workspaceInvitation.update({
      where: { id: expiredBody.invitation.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredValidation = await app.inject({
      method: 'POST',
      url: '/auth/invitations/validate',
      headers: originHeaders(),
      payload: { token: expiredBody.activationToken },
    });
    expect(expiredValidation.statusCode).toBe(410);
    expect(expiredValidation.json().error.code).toBe('INVITATION_EXPIRED');

    const audit = await app.inject({
      method: 'GET',
      url: '/audit-logs?page=1&pageSize=100',
      headers: { cookie: adminCookie },
    });
    expect(audit.statusCode).toBe(200);
    const auditText = JSON.stringify(audit.json());
    expect(auditText).not.toContain(createdBody.activationToken);
    expect(auditText).not.toContain('invited-pass-12345');
    expect(auditText).toContain('MEMBER_INVITED');
    expect(auditText).toContain('INVITATION_ACCEPTED');
  });
});
