import { assertTestDatabaseUrl, createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app/build-app.js';
import type { AppConfig } from '../../config/env.js';
import { hashPassword } from '../auth/password.service.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (testDatabaseUrl) assertTestDatabaseUrl(testDatabaseUrl);
const describeIntegration = testDatabaseUrl ? describe : describe.skip;

describeIntegration('Prompt 04 ticket core', () => {
  const db = createDatabaseClient(testDatabaseUrl!);
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const password = 'tickets-pass-123';
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceA = '';
  let workspaceB = '';
  let adminAId = '';
  let adminBId = '';
  let managerId = '';
  let supportId = '';
  let analystId = '';
  let organizationA = '';
  let organizationA2 = '';
  let organizationB = '';
  let projectA = '';
  let projectA2 = '';
  let projectB = '';
  let contactA = '';
  let contactA2 = '';
  let contactB = '';

  const emails = {
    adminA: `tickets-admin-a-${suffix}@example.test`,
    adminB: `tickets-admin-b-${suffix}@example.test`,
    manager: `tickets-manager-${suffix}@example.test`,
    support: `tickets-support-${suffix}@example.test`,
    analyst: `tickets-analyst-${suffix}@example.test`,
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
    const [wa, wb] = await Promise.all([
      db.workspace.create({ data: { name: `Tickets A ${suffix}`, slug: `tickets-a-${suffix}` } }),
      db.workspace.create({ data: { name: `Tickets B ${suffix}`, slug: `tickets-b-${suffix}` } }),
    ]);
    workspaceA = wa.id;
    workspaceB = wb.id;

    const users = await Promise.all([
      db.user.create({ data: { name: 'Admin A', email: emails.adminA, passwordHash } }),
      db.user.create({ data: { name: 'Admin B', email: emails.adminB, passwordHash } }),
      db.user.create({ data: { name: 'Manager A', email: emails.manager, passwordHash } }),
      db.user.create({ data: { name: 'Support A', email: emails.support, passwordHash } }),
      db.user.create({ data: { name: 'Analyst A', email: emails.analyst, passwordHash } }),
    ]);
    adminAId = users[0]!.id;
    adminBId = users[1]!.id;
    managerId = users[2]!.id;
    supportId = users[3]!.id;
    analystId = users[4]!.id;
    await db.workspaceMembership.createMany({
      data: [
        { userId: adminAId, workspaceId: workspaceA, role: 'ADMIN', status: 'ACTIVE' },
        { userId: adminBId, workspaceId: workspaceB, role: 'ADMIN', status: 'ACTIVE' },
        { userId: managerId, workspaceId: workspaceA, role: 'MANAGER', status: 'ACTIVE' },
        { userId: supportId, workspaceId: workspaceA, role: 'SUPPORT', status: 'ACTIVE' },
        { userId: analystId, workspaceId: workspaceA, role: 'ANALYST', status: 'ACTIVE' },
      ],
    });

    const [oa, oa2, ob] = await Promise.all([
      db.organization.create({ data: { workspaceId: workspaceA, name: `Alpha ${suffix}` } }),
      db.organization.create({ data: { workspaceId: workspaceA, name: `Beta ${suffix}` } }),
      db.organization.create({ data: { workspaceId: workspaceB, name: `Outside ${suffix}` } }),
    ]);
    organizationA = oa.id;
    organizationA2 = oa2.id;
    organizationB = ob.id;

    const [pa, pa2, pb] = await Promise.all([
      db.project.create({ data: { workspaceId: workspaceA, organizationId: organizationA, name: 'Obra Alpha' } }),
      db.project.create({ data: { workspaceId: workspaceA, organizationId: organizationA2, name: 'Obra Beta' } }),
      db.project.create({ data: { workspaceId: workspaceB, organizationId: organizationB, name: 'Obra Externa' } }),
    ]);
    projectA = pa.id;
    projectA2 = pa2.id;
    projectB = pb.id;

    const [ca, ca2, cb] = await Promise.all([
      db.contact.create({ data: { workspaceId: workspaceA, organizationId: organizationA, projectId: projectA, name: 'Contato Alpha' } }),
      db.contact.create({ data: { workspaceId: workspaceA, organizationId: organizationA2, projectId: projectA2, name: 'Contato Beta' } }),
      db.contact.create({ data: { workspaceId: workspaceB, organizationId: organizationB, projectId: projectB, name: 'Contato Externo' } }),
    ]);
    contactA = ca.id;
    contactA2 = ca2.id;
    contactB = cb.id;

    app = await buildApp({ config, databaseClient: db, database: { check: async () => undefined } });
  });

  afterAll(async () => {
    if (app) await app.close();
    const workspaceIds = [workspaceA, workspaceB].filter(Boolean);
    const userIds = [adminAId, adminBId, managerId, supportId, analystId].filter(Boolean);
    await db.ticketEvent.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.ticketMessage.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.ticket.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
    await db.workspaceTicketCounter.deleteMany({ where: { workspaceId: { in: workspaceIds } } });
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
    const response = await app.inject({ method: 'POST', url: '/auth/login', headers: originHeaders(), payload: { email, password } });
    expect(response.statusCode).toBe(200);
    const header = response.headers['set-cookie'];
    expect(header).toBeTruthy();
    return Array.isArray(header) ? header[0]! : header!;
  }

  async function createTicket(cookie: string, overrides: Record<string, unknown> = {}) {
    return app.inject({
      method: 'POST',
      url: '/tickets',
      headers: originHeaders(cookie),
      payload: {
        organizationId: organizationA,
        projectId: projectA,
        contactId: contactA,
        type: 'ERROR',
        channel: 'WHATSAPP_GROUP',
        subject: `Erro ao gerar termo ${suffix}`,
        description: 'Cliente relata falha reproduzível no fluxo de geração do termo.',
        ...overrides,
      },
    });
  }

  it('creates, numbers, searches, classifies and assigns tickets with audit records', async () => {
    const cookie = await login(emails.support);
    const firstResponse = await createTicket(cookie);
    expect(firstResponse.statusCode).toBe(201);
    const first = firstResponse.json<{ id: string; number: number; status: string; priority: string | null }>();
    expect(first.number).toBe(1);
    expect(first.status).toBe('NEW');
    expect(first.priority).toBeNull();

    const secondResponse = await createTicket(cookie, { subject: `Dúvida ${suffix}`, type: 'QUESTION', projectId: null, contactId: null });
    expect(secondResponse.statusCode).toBe(201);
    expect(secondResponse.json().number).toBe(2);

    const search = await app.inject({ method: 'GET', url: '/tickets?q=%231', headers: { cookie } });
    expect(search.statusCode).toBe(200);
    expect(search.json().items.some((item: { id: string }) => item.id === first.id)).toBe(true);

    const filtered = await app.inject({ method: 'GET', url: `/tickets?organizationId=${organizationA}&type=ERROR`, headers: { cookie } });
    expect(filtered.statusCode).toBe(200);
    expect(filtered.json().items.some((item: { id: string }) => item.id === first.id)).toBe(true);

    const paged = await app.inject({ method: 'GET', url: '/tickets?page=1&pageSize=1', headers: { cookie } });
    expect(paged.statusCode).toBe(200);
    expect(paged.json().items).toHaveLength(1);
    expect(paged.json().pagination.total).toBeGreaterThanOrEqual(2);
    expect(paged.json().pagination.totalPages).toBeGreaterThanOrEqual(2);

    const prematureStatusChange = await app.inject({
      method: 'PATCH',
      url: `/tickets/${first.id}`,
      headers: originHeaders(cookie),
      payload: { status: 'IN_PROGRESS' },
    });
    expect(prematureStatusChange.statusCode).toBe(400);

    const update = await app.inject({
      method: 'PATCH',
      url: `/tickets/${first.id}`,
      headers: originHeaders(cookie),
      payload: { subject: `Erro crítico ${suffix}`, priority: 'HIGH' },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json().priority).toBe('HIGH');

    const assign = await app.inject({
      method: 'POST',
      url: `/tickets/${first.id}/assign`,
      headers: originHeaders(cookie),
      payload: { userId: managerId },
    });
    expect(assign.statusCode).toBe(200);
    expect(assign.json().assignedToUserId).toBe(managerId);

    const audit = await db.auditLog.findMany({ where: { workspaceId: workspaceA, entityId: first.id }, select: { action: true } });
    expect(audit.map((item) => item.action)).toEqual(expect.arrayContaining(['TICKET_CREATED', 'TICKET_UPDATED', 'TICKET_PRIORITY_CHANGED', 'TICKET_ASSIGNEE_CHANGED']));
  });

  it('rejects invalid client relations and inactive client context', async () => {
    const cookie = await login(emails.adminA);
    const wrongProject = await createTicket(cookie, { projectId: projectA2, contactId: null });
    expect(wrongProject.statusCode).toBe(409);
    expect(wrongProject.json().error.code).toBe('PROJECT_ORGANIZATION_MISMATCH');

    const wrongContact = await createTicket(cookie, { projectId: null, contactId: contactA2 });
    expect(wrongContact.statusCode).toBe(409);
    expect(wrongContact.json().error.code).toBe('CONTACT_ORGANIZATION_MISMATCH');

    await db.organization.update({ where: { id: organizationA2 }, data: { status: 'INACTIVE' } });
    const inactive = await createTicket(cookie, { organizationId: organizationA2, projectId: null, contactId: null });
    expect(inactive.statusCode).toBe(409);
    expect(inactive.json().error.code).toBe('ORGANIZATION_INACTIVE');
  });

  it('enforces ticket RBAC on the server', async () => {
    const supportCookie = await login(emails.support);
    const created = await createTicket(supportCookie, { subject: `RBAC ${suffix}`, projectId: null, contactId: null });
    expect(created.statusCode).toBe(201);
    const ticketId = created.json().id as string;

    expect((await app.inject({ method: 'PATCH', url: `/tickets/${ticketId}`, headers: originHeaders(supportCookie), payload: { priority: 'MEDIUM' } })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: `/tickets/${ticketId}/assign`, headers: originHeaders(supportCookie), payload: { userId: supportId } })).statusCode).toBe(200);

    const analystCookie = await login(emails.analyst);
    expect((await app.inject({ method: 'GET', url: '/tickets', headers: { cookie: analystCookie } })).statusCode).toBe(200);
    expect((await createTicket(analystCookie, { projectId: null, contactId: null })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PATCH', url: `/tickets/${ticketId}`, headers: originHeaders(analystCookie), payload: { priority: 'LOW' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/tickets/${ticketId}/assign`, headers: originHeaders(analystCookie), payload: { userId: analystId } })).statusCode).toBe(403);
  });

  it('prevents Workspace A from accessing Workspace B tickets and keeps numbering per workspace', async () => {
    const cookieB = await login(emails.adminB);
    const outside = await app.inject({
      method: 'POST',
      url: '/tickets',
      headers: originHeaders(cookieB),
      payload: {
        organizationId: organizationB,
        projectId: projectB,
        contactId: contactB,
        type: 'INCIDENT',
        channel: 'EMAIL',
        subject: `Incidente externo ${suffix}`,
        description: 'Chamado exclusivo do Workspace B.',
      },
    });
    expect(outside.statusCode).toBe(201);
    expect(outside.json().number).toBe(1);
    const outsideId = outside.json().id as string;

    const cookieA = await login(emails.adminA);
    expect((await app.inject({ method: 'GET', url: `/tickets/${outsideId}`, headers: { cookie: cookieA } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PATCH', url: `/tickets/${outsideId}`, headers: originHeaders(cookieA), payload: { priority: 'HIGH' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/tickets/${outsideId}/assign`, headers: originHeaders(cookieA), payload: { userId: adminAId } })).statusCode).toBe(404);

    const listForeign = await app.inject({ method: 'GET', url: `/tickets?organizationId=${organizationB}`, headers: { cookie: cookieA } });
    expect(listForeign.statusCode).toBe(200);
    expect(listForeign.json().items).toHaveLength(0);

    const createForeign = await createTicket(cookieA, { organizationId: organizationB, projectId: null, contactId: null });
    expect(createForeign.statusCode).toBe(404);

    const own = await createTicket(cookieA, { subject: `Assignee tenant ${suffix}`, projectId: null, contactId: null });
    const invalidAssignee = await app.inject({ method: 'POST', url: `/tickets/${own.json().id}/assign`, headers: originHeaders(cookieA), payload: { userId: adminBId } });
    expect(invalidAssignee.statusCode).toBe(404);
    expect(invalidAssignee.json().error.code).toBe('TICKET_ASSIGNEE_NOT_FOUND');
  });
});
