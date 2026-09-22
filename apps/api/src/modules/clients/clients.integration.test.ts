import { assertTestDatabaseUrl, createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app/build-app.js';
import type { AppConfig } from '../../config/env.js';
import { hashPassword } from '../auth/password.service.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) assertTestDatabaseUrl(testDatabaseUrl);
const describeIntegration = testDatabaseUrl ? describe : describe.skip;

describeIntegration('Prompt 03 clients domain', () => {
  const db = createDatabaseClient(testDatabaseUrl!);
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'clients-pass-123';
  let app: Awaited<ReturnType<typeof buildApp>>;

  let workspaceA = '';
  let workspaceB = '';
  let workspaceC = '';
  let adminAId = '';
  let adminBId = '';
  let managerId = '';
  let supportId = '';
  let analystId = '';
  let switchUserId = '';

  const emails = {
    adminA: `clients-admin-a-${suffix}@example.test`,
    adminB: `clients-admin-b-${suffix}@example.test`,
    manager: `clients-manager-${suffix}@example.test`,
    support: `clients-support-${suffix}@example.test`,
    analyst: `clients-analyst-${suffix}@example.test`,
    switchUser: `clients-switch-${suffix}@example.test`,
  };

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
    const [a, b, c] = await Promise.all([
      db.workspace.create({ data: { name: `Clients A ${suffix}`, slug: `clients-a-${suffix}` } }),
      db.workspace.create({ data: { name: `Clients B ${suffix}`, slug: `clients-b-${suffix}` } }),
      db.workspace.create({ data: { name: `Clients C ${suffix}`, slug: `clients-c-${suffix}` } }),
    ]);
    workspaceA = a.id;
    workspaceB = b.id;
    workspaceC = c.id;

    const users = await Promise.all([
      db.user.create({ data: { name: 'Admin A', email: emails.adminA, passwordHash } }),
      db.user.create({ data: { name: 'Admin B', email: emails.adminB, passwordHash } }),
      db.user.create({ data: { name: 'Manager A', email: emails.manager, passwordHash } }),
      db.user.create({ data: { name: 'Support A', email: emails.support, passwordHash } }),
      db.user.create({ data: { name: 'Analyst A', email: emails.analyst, passwordHash } }),
      db.user.create({ data: { name: 'Switch User', email: emails.switchUser, passwordHash } }),
    ]);
    adminAId = users[0]!.id;
    adminBId = users[1]!.id;
    managerId = users[2]!.id;
    supportId = users[3]!.id;
    analystId = users[4]!.id;
    switchUserId = users[5]!.id;

    await db.workspaceMembership.createMany({
      data: [
        { userId: adminAId, workspaceId: workspaceA, role: 'ADMIN', status: 'ACTIVE' },
        { userId: adminBId, workspaceId: workspaceB, role: 'ADMIN', status: 'ACTIVE' },
        { userId: managerId, workspaceId: workspaceA, role: 'MANAGER', status: 'ACTIVE' },
        { userId: supportId, workspaceId: workspaceA, role: 'SUPPORT', status: 'ACTIVE' },
        { userId: analystId, workspaceId: workspaceA, role: 'ANALYST', status: 'ACTIVE' },
        { userId: switchUserId, workspaceId: workspaceA, role: 'ADMIN', status: 'ACTIVE' },
        { userId: switchUserId, workspaceId: workspaceC, role: 'ADMIN', status: 'ACTIVE' },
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
    const workspaceIds = [workspaceA, workspaceB, workspaceC].filter(Boolean);
    const userIds = [adminAId, adminBId, managerId, supportId, analystId, switchUserId].filter(Boolean);
    await db.auditLog.deleteMany({ where: { OR: [{ workspaceId: { in: workspaceIds } }, { actorUserId: { in: userIds } }] } });
    await db.contact.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.project.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.organization.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.session.deleteMany({ where: { userId: { in: userIds } } });
    await db.workspaceInvitation.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.workspaceMembership.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.workspace.deleteMany({ where: { id: { in: workspaceIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await disconnectDatabase(db);
  });

  function originHeaders(cookie?: string) {
    return cookie ? { origin: config.WEB_ORIGIN, cookie } : { origin: config.WEB_ORIGIN };
  }

  async function login(email: string) {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: originHeaders(),
      payload: { email, password },
    });
    expect(response.statusCode).toBe(200);
    const header = response.headers['set-cookie'];
    expect(header).toBeTruthy();
    return Array.isArray(header) ? header[0]! : header!;
  }

  async function createOrganization(cookie: string, name: string) {
    const response = await app.inject({
      method: 'POST',
      url: '/organizations',
      headers: originHeaders(cookie),
      payload: { name, notes: 'Cadastro de teste' },
    });
    expect(response.statusCode).toBe(201);
    return response.json<{ id: string; name: string; status: string }>();
  }

  it('supports client CRUD, pagination/search, lifecycle and relation integrity', async () => {
    const cookie = await login(emails.adminA);
    const first = await createOrganization(cookie, `Alpha ${suffix}`);
    const second = await createOrganization(cookie, `Beta ${suffix}`);
    await createOrganization(cookie, `Gamma ${suffix}`);

    const paged = await app.inject({
      method: 'GET',
      url: '/organizations?page=1&pageSize=2',
      headers: { cookie },
    });
    expect(paged.statusCode).toBe(200);
    expect(paged.json().items).toHaveLength(2);
    expect(paged.json().pagination.total).toBeGreaterThanOrEqual(3);

    const search = await app.inject({
      method: 'GET',
      url: `/organizations?q=${encodeURIComponent(`Alpha ${suffix}`)}`,
      headers: { cookie },
    });
    expect(search.statusCode).toBe(200);
    expect(search.json().items.some((item: { id: string }) => item.id === first.id)).toBe(true);

    const projectResponse = await app.inject({
      method: 'POST',
      url: `/organizations/${first.id}/projects`,
      headers: originHeaders(cookie),
      payload: { name: `Residencial ${suffix}`, code: `RES-${suffix.slice(-6)}` },
    });
    expect(projectResponse.statusCode).toBe(201);
    const project = projectResponse.json<{ id: string }>();

    const contactResponse = await app.inject({
      method: 'POST',
      url: '/contacts',
      headers: originHeaders(cookie),
      payload: {
        organizationId: first.id,
        projectId: project.id,
        name: 'Contato Alpha',
        email: `Contact-${suffix}@Example.Test`,
        phone: '+55 79 99999-0000',
        roleTitle: 'Almoxarife',
      },
    });
    expect(contactResponse.statusCode).toBe(201);
    const contact = contactResponse.json<{ id: string; email: string }>();
    expect(contact.email).toBe(`contact-${suffix}@example.test`);

    const mismatch = await app.inject({
      method: 'POST',
      url: '/contacts',
      headers: originHeaders(cookie),
      payload: { organizationId: second.id, projectId: project.id, name: 'Relação inválida' },
    });
    expect(mismatch.statusCode).toBe(409);
    expect(mismatch.json().error.code).toBe('PROJECT_ORGANIZATION_MISMATCH');

    const disableOrg = await app.inject({
      method: 'POST',
      url: `/organizations/${first.id}/disable`,
      headers: originHeaders(cookie),
    });
    expect(disableOrg.statusCode).toBe(200);

    const projectUnderInactive = await app.inject({
      method: 'POST',
      url: `/organizations/${first.id}/projects`,
      headers: originHeaders(cookie),
      payload: { name: 'Bloqueado' },
    });
    expect(projectUnderInactive.statusCode).toBe(409);
    expect(projectUnderInactive.json().error.code).toBe('ORGANIZATION_INACTIVE');

    const contactUnderInactive = await app.inject({
      method: 'POST',
      url: '/contacts',
      headers: originHeaders(cookie),
      payload: { organizationId: first.id, name: 'Bloqueado' },
    });
    expect(contactUnderInactive.statusCode).toBe(409);

    await app.inject({
      method: 'POST',
      url: `/organizations/${first.id}/enable`,
      headers: originHeaders(cookie),
    });
    const disableProject = await app.inject({
      method: 'POST',
      url: `/projects/${project.id}/disable`,
      headers: originHeaders(cookie),
    });
    expect(disableProject.statusCode).toBe(200);

    const contactUnderInactiveProject = await app.inject({
      method: 'POST',
      url: '/contacts',
      headers: originHeaders(cookie),
      payload: { organizationId: first.id, projectId: project.id, name: 'Bloqueado projeto' },
    });
    expect(contactUnderInactiveProject.statusCode).toBe(409);
    expect(contactUnderInactiveProject.json().error.code).toBe('PROJECT_INACTIVE');

    await app.inject({
      method: 'POST',
      url: `/projects/${project.id}/enable`,
      headers: originHeaders(cookie),
    });
    const disabledContact = await app.inject({
      method: 'POST',
      url: `/contacts/${contact.id}/disable`,
      headers: originHeaders(cookie),
    });
    expect(disabledContact.statusCode).toBe(200);

    const inactiveContacts = await app.inject({
      method: 'GET',
      url: `/contacts?organizationId=${first.id}&status=INACTIVE`,
      headers: { cookie },
    });
    expect(inactiveContacts.statusCode).toBe(200);
    expect(inactiveContacts.json().items.some((item: { id: string }) => item.id === contact.id)).toBe(true);

    const stored = await db.contact.findUnique({ where: { id: contact.id } });
    expect(stored?.status).toBe('INACTIVE');

    const auditActions = await db.auditLog.findMany({
      where: { workspaceId: workspaceA, entityId: { in: [first.id, project.id, contact.id] } },
      select: { action: true },
    });
    expect(auditActions.map((item) => item.action)).toEqual(
      expect.arrayContaining([
        'ORGANIZATION_CREATED',
        'ORGANIZATION_DISABLED',
        'ORGANIZATION_ENABLED',
        'PROJECT_CREATED',
        'PROJECT_DISABLED',
        'PROJECT_ENABLED',
        'CONTACT_CREATED',
        'CONTACT_DISABLED',
      ]),
    );
  });

  it('enforces the Prompt 03 role matrix on the server', async () => {
    const managerCookie = await login(emails.manager);
    const supportCookie = await login(emails.support);
    const analystCookie = await login(emails.analyst);

    const managerCreate = await app.inject({
      method: 'POST',
      url: '/organizations',
      headers: originHeaders(managerCookie),
      payload: { name: `Manager Client ${suffix}` },
    });
    expect(managerCreate.statusCode).toBe(201);
    const managerOrg = managerCreate.json<{ id: string }>();
    const managerDisable = await app.inject({
      method: 'POST',
      url: `/organizations/${managerOrg.id}/disable`,
      headers: originHeaders(managerCookie),
    });
    expect(managerDisable.statusCode).toBe(200);

    const supportCreate = await app.inject({
      method: 'POST',
      url: '/organizations',
      headers: originHeaders(supportCookie),
      payload: { name: `Support Client ${suffix}` },
    });
    expect(supportCreate.statusCode).toBe(201);
    const supportOrg = supportCreate.json<{ id: string }>();
    const supportDisable = await app.inject({
      method: 'POST',
      url: `/organizations/${supportOrg.id}/disable`,
      headers: originHeaders(supportCookie),
    });
    expect(supportDisable.statusCode).toBe(403);

    const analystRead = await app.inject({ method: 'GET', url: '/organizations', headers: { cookie: analystCookie } });
    expect(analystRead.statusCode).toBe(200);
    const analystCreate = await app.inject({
      method: 'POST',
      url: '/organizations',
      headers: originHeaders(analystCookie),
      payload: { name: 'Analyst must not create' },
    });
    expect(analystCreate.statusCode).toBe(403);
    const analystDisable = await app.inject({
      method: 'POST',
      url: `/organizations/${supportOrg.id}/disable`,
      headers: originHeaders(analystCookie),
    });
    expect(analystDisable.statusCode).toBe(403);
  });

  it('prevents Workspace A from reading or mutating Workspace B client entities even with valid IDs', async () => {
    const cookieA = await login(emails.adminA);
    const orgA = await createOrganization(cookieA, `Tenant A ${suffix}`);

    const orgB = await db.organization.create({
      data: { workspaceId: workspaceB, name: `Secret B ${suffix}` },
    });
    const projectB = await db.project.create({
      data: { workspaceId: workspaceB, organizationId: orgB.id, name: `Project B ${suffix}` },
    });
    const contactB = await db.contact.create({
      data: {
        workspaceId: workspaceB,
        organizationId: orgB.id,
        projectId: projectB.id,
        name: `Contact B ${suffix}`,
      },
    });

    const attempts = await Promise.all([
      app.inject({ method: 'GET', url: `/organizations/${orgB.id}`, headers: { cookie: cookieA } }),
      app.inject({ method: 'PATCH', url: `/organizations/${orgB.id}`, headers: originHeaders(cookieA), payload: { name: 'Intrusão' } }),
      app.inject({ method: 'POST', url: `/organizations/${orgB.id}/disable`, headers: originHeaders(cookieA) }),
      app.inject({ method: 'GET', url: `/organizations/${orgB.id}/projects`, headers: { cookie: cookieA } }),
      app.inject({ method: 'POST', url: `/organizations/${orgB.id}/projects`, headers: originHeaders(cookieA), payload: { name: 'Intrusão' } }),
      app.inject({ method: 'GET', url: `/projects/${projectB.id}`, headers: { cookie: cookieA } }),
      app.inject({ method: 'PATCH', url: `/projects/${projectB.id}`, headers: originHeaders(cookieA), payload: { name: 'Intrusão' } }),
      app.inject({ method: 'GET', url: `/contacts/${contactB.id}`, headers: { cookie: cookieA } }),
      app.inject({ method: 'PATCH', url: `/contacts/${contactB.id}`, headers: originHeaders(cookieA), payload: { name: 'Intrusão' } }),
      app.inject({ method: 'POST', url: `/contacts/${contactB.id}/disable`, headers: originHeaders(cookieA) }),
    ]);
    expect(attempts.map((response) => response.statusCode)).toEqual([
      404, 404, 404, 404, 404, 404, 404, 404, 404, 404,
    ]);

    const filtered = await app.inject({
      method: 'GET',
      url: `/contacts?q=${encodeURIComponent(`Contact B ${suffix}`)}&organizationId=${orgB.id}&projectId=${projectB.id}`,
      headers: { cookie: cookieA },
    });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().items).toHaveLength(0);

    const crossTenantContact = await app.inject({
      method: 'POST',
      url: '/contacts',
      headers: originHeaders(cookieA),
      payload: { organizationId: orgB.id, name: 'Intrusão' },
    });
    expect(crossTenantContact.statusCode).toBe(404);

    const crossTenantProjectRelation = await app.inject({
      method: 'POST',
      url: '/contacts',
      headers: originHeaders(cookieA),
      payload: { organizationId: orgA.id, projectId: projectB.id, name: 'Intrusão' },
    });
    expect(crossTenantProjectRelation.statusCode).toBe(404);
  });

  it('switches Workspace context without leaking organizations from the previous tenant', async () => {
    const orgA = await db.organization.create({ data: { workspaceId: workspaceA, name: `Switch A ${suffix}` } });
    const orgC = await db.organization.create({ data: { workspaceId: workspaceC, name: `Switch C ${suffix}` } });
    const cookie = await login(emails.switchUser);

    const noWorkspace = await app.inject({ method: 'GET', url: '/organizations', headers: { cookie } });
    expect(noWorkspace.statusCode).toBe(409);

    const selectA = await app.inject({
      method: 'POST',
      url: '/auth/select-workspace',
      headers: originHeaders(cookie),
      payload: { workspaceId: workspaceA },
    });
    expect(selectA.statusCode).toBe(200);
    const listA = await app.inject({ method: 'GET', url: '/organizations', headers: { cookie } });
    expect(listA.statusCode).toBe(200);
    expect(listA.json().items.some((item: { id: string }) => item.id === orgA.id)).toBe(true);
    expect(listA.json().items.some((item: { id: string }) => item.id === orgC.id)).toBe(false);

    const selectC = await app.inject({
      method: 'POST',
      url: '/auth/select-workspace',
      headers: originHeaders(cookie),
      payload: { workspaceId: workspaceC },
    });
    expect(selectC.statusCode).toBe(200);
    const listC = await app.inject({ method: 'GET', url: '/organizations', headers: { cookie } });
    expect(listC.statusCode).toBe(200);
    expect(listC.json().items.some((item: { id: string }) => item.id === orgC.id)).toBe(true);
    expect(listC.json().items.some((item: { id: string }) => item.id === orgA.id)).toBe(false);
  });
});
