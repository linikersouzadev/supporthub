import { randomUUID } from 'node:crypto';
import {
  assertTestDatabaseUrl,
  createDatabaseClient,
  disconnectDatabase,
  Prisma,
} from '@supporthub/db';
import type { Role } from '@supporthub/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../app/build-app.js';
import type { AppConfig } from '../../config/env.js';
import { hashPassword } from '../auth/password.service.js';

const url = process.env.TEST_DATABASE_URL;
if (url) assertTestDatabaseUrl(url);
const integration = url ? describe : describe.skip;
integration('Prompt 05 conversation, timeline and workflow', () => {
  const db = createDatabaseClient(url!);
  const suffix = randomUUID();
  const roles: Role[] = ['ADMIN', 'MANAGER', 'SUPPORT', 'ANALYST'];
  const ids: Partial<Record<Role, string>> = {};
  const cookies: Partial<Record<Role, string>> = {};
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceId = '',
    outsideWorkspaceId = '',
    organizationId = '',
    otherOrganizationId = '',
    contactId = '',
    outsideContactId = '',
    outsideTicketId = '';
  const config: AppConfig = {
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: 3333,
    LOG_LEVEL: 'silent',
    BODY_LIMIT: 1048576,
    WEB_ORIGIN: 'http://localhost:5173',
    APP_URL: 'http://localhost:5173',
    DATABASE_URL: url!,
    SESSION_COOKIE_NAME: 'supporthub_session',
    SESSION_TTL_HOURS: 168,
    INVITATION_TTL_HOURS: 72,
    LOGIN_RATE_LIMIT_MAX: 100,
    LOGIN_RATE_LIMIT_WINDOW_SECONDS: 60,
  };
  beforeAll(async () => {
    const passwordHash = await hashPassword('workflow-test-password');
    workspaceId = (
      await db.workspace.create({ data: { name: 'Workflow A', slug: `workflow-a-${suffix}` } })
    ).id;
    outsideWorkspaceId = (
      await db.workspace.create({ data: { name: 'Workflow B', slug: `workflow-b-${suffix}` } })
    ).id;
    app = await buildApp({
      config,
      databaseClient: db,
      database: { check: async () => undefined },
    });
    for (const role of roles) {
      const email = `${role.toLowerCase()}-${suffix}@example.test`;
      const user = await db.user.create({
        data: { name: `Workflow ${role}`, email, passwordHash },
      });
      ids[role] = user.id;
      await db.workspaceMembership.create({ data: { userId: user.id, workspaceId, role } });
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { origin: config.WEB_ORIGIN },
        payload: { email, password: 'workflow-test-password' },
      });
      expect(login.statusCode, login.body).toBe(200);
      const cookie = login.headers['set-cookie'];
      cookies[role] = Array.isArray(cookie) ? cookie[0]! : cookie!;
    }
    organizationId = (await db.organization.create({ data: { workspaceId, name: 'Cliente A' } }))
      .id;
    otherOrganizationId = (
      await db.organization.create({ data: { workspaceId, name: 'Outro cliente A' } })
    ).id;
    const outsideOrganizationId = (
      await db.organization.create({ data: { workspaceId: outsideWorkspaceId, name: 'Cliente B' } })
    ).id;
    contactId = (
      await db.contact.create({
        data: { workspaceId, organizationId, name: 'Cliente registrável' },
      })
    ).id;
    outsideContactId = (
      await db.contact.create({
        data: {
          workspaceId: outsideWorkspaceId,
          organizationId: outsideOrganizationId,
          name: 'Contato B secreto',
        },
      })
    ).id;
    outsideTicketId = (
      await db.ticket.create({
        data: {
          workspaceId: outsideWorkspaceId,
          organizationId: outsideOrganizationId,
          createdByUserId: ids.ADMIN!,
          number: 1,
          type: 'QUESTION',
          channel: 'OTHER',
          subject: 'Chamado B secreto',
          description: 'Contexto B',
        },
      })
    ).id;
  }, 30_000);
  afterAll(async () => {
    if (app) await app.close();
    const workspaces = [workspaceId, outsideWorkspaceId].filter(Boolean);
    const users = Object.values(ids);
    await db.ticketEvent.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.ticketMessage.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.ticket.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspaceTicketCounter.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.auditLog.deleteMany({
      where: { OR: [{ workspaceId: { in: workspaces } }, { actorUserId: { in: users } }] },
    });
    await db.contact.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.project.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.organization.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.session.deleteMany({ where: { userId: { in: users } } });
    await db.workspaceMembership.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspace.deleteMany({ where: { id: { in: workspaces } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await disconnectDatabase(db);
  });
  const headers = (role: Role = 'SUPPORT') => ({
    cookie: cookies[role]!,
    origin: config.WEB_ORIGIN,
  });
  const read = async (id: string) =>
    (await app.inject({ method: 'GET', url: `/tickets/${id}`, headers: headers() })).json();
  const send = (id: string, endpoint: string, payload: object, role: Role = 'SUPPORT') =>
    app.inject({
      method: 'POST',
      url: `/tickets/${id}/${endpoint}`,
      headers: headers(role),
      payload,
    });
  async function create(overrides: object = {}) {
    const response = await app.inject({
      method: 'POST',
      url: '/tickets',
      headers: headers(),
      payload: {
        organizationId,
        type: 'ERROR',
        channel: 'EMAIL',
        subject: 'Chamado para atendimento',
        description: 'Descrição original preservada.',
        priority: 'HIGH',
        assignedToUserId: ids.SUPPORT,
        ...overrides,
      },
    });
    expect(response.statusCode, response.body).toBe(201);
    return response.json();
  }
  async function transition(id: string, toStatus: string, reason?: string) {
    const current = await read(id);
    const response = await send(id, 'transitions', {
      toStatus,
      expectedVersion: current.version,
      ...(reason ? { reason } : {}),
    });
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  }
  async function inProgress(overrides: object = {}) {
    const ticket = await create(overrides);
    await transition(ticket.id, 'TRIAGE');
    return transition(ticket.id, 'IN_PROGRESS');
  }
  const message = (
    id: string,
    kind = 'INTERNAL_NOTE',
    content = 'Conteúdo operacional.',
    clientMessageId = randomUUID(),
    extra: object = {},
    role: Role = 'SUPPORT',
  ) => send(id, 'messages', { kind, content, clientMessageId, ...extra }, role);

  it('preserves three message kinds, authorship, escaping and a unique first response', async () => {
    const ticket = await create();
    const note = await message(ticket.id, 'INTERNAL_NOTE', '  <img src=x onerror=alert(1)>  ');
    expect(note.statusCode, note.body).toBe(201);
    expect(note.json().message.content).toBe('<img src=x onerror=alert(1)>');
    expect(note.json().message.recordedBy.id).toBe(ids.SUPPORT);
    expect((await read(ticket.id)).firstResponseAt).toBeNull();
    expect(
      (
        await message(ticket.id, 'CUSTOMER_MESSAGE', 'Cliente informou o erro.', randomUUID(), {
          contactId,
        })
      ).statusCode,
    ).toBe(201);
    expect((await read(ticket.id)).firstResponseAt).toBeNull();
    expect((await message(ticket.id, 'PUBLIC_REPLY', 'Orientação registrada.')).statusCode).toBe(
      201,
    );
    const firstResponse = (await read(ticket.id)).firstResponseAt;
    expect(firstResponse).toBeTruthy();
    await message(ticket.id, 'PUBLIC_REPLY', 'Segunda orientação.');
    expect((await read(ticket.id)).firstResponseAt).toBe(firstResponse);
    const events = await db.ticketEvent.findMany({
      where: { workspaceId, ticketId: ticket.id },
      orderBy: { sequence: 'asc' },
    });
    expect(events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(events.filter((event) => event.type === 'MESSAGE_CREATED')).toHaveLength(4);
    const audits = await db.auditLog.findMany({
      where: { workspaceId, entityId: ticket.id, action: 'MESSAGE_CREATED' },
    });
    expect(audits).toHaveLength(4);
    expect(JSON.stringify(audits)).not.toContain('onerror');
  });

  it('replays a message once, rejects changed payload/actor and checks current permissions', async () => {
    const ticket = await create();
    const key = randomUUID();
    const first = await message(ticket.id, 'INTERNAL_NOTE', 'Nota única.', key);
    const version = (await read(ticket.id)).version;
    const replay = await message(ticket.id, 'INTERNAL_NOTE', 'Nota única.', key);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().message.id).toBe(first.json().message.id);
    expect((await read(ticket.id)).version).toBe(version);
    expect((await message(ticket.id, 'INTERNAL_NOTE', 'Alterada.', key)).json().error.code).toBe(
      'MESSAGE_ID_CONFLICT',
    );
    expect(
      (await message(ticket.id, 'INTERNAL_NOTE', 'Nota única.', key, {}, 'ADMIN')).statusCode,
    ).toBe(409);
    await db.workspaceMembership.update({
      where: { userId_workspaceId: { userId: ids.SUPPORT!, workspaceId } },
      data: { role: 'ANALYST' },
    });
    try {
      expect((await message(ticket.id, 'INTERNAL_NOTE', 'Nota única.', key)).statusCode).toBe(403);
    } finally {
      await db.workspaceMembership.update({
        where: { userId_workspaceId: { userId: ids.SUPPORT!, workspaceId } },
        data: { role: 'SUPPORT' },
      });
    }
  });

  it('validates payloads, contact ownership and the active contact', async () => {
    const ticket = await create();
    for (const extra of [
      { workspaceId },
      { recordedByUserId: ids.ADMIN },
      { createdAt: new Date().toISOString() },
      { status: 'RESOLVED' },
    ]) {
      expect(
        (await message(ticket.id, 'INTERNAL_NOTE', 'Nota.', randomUUID(), extra)).statusCode,
      ).toBe(400);
    }
    expect((await message(ticket.id, 'INTERNAL_NOTE', '   ')).statusCode).toBe(400);
    expect((await message(ticket.id, 'PUBLIC_REPLY', 'a'.repeat(8001))).statusCode).toBe(400);
    expect(
      (await message(ticket.id, 'PUBLIC_REPLY', 'Resposta.', randomUUID(), { contactId }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await message(ticket.id, 'CUSTOMER_MESSAGE', 'Registro.', randomUUID(), {
          contactId: outsideContactId,
        })
      ).statusCode,
    ).toBe(404);
    const other = await db.contact.create({
      data: { workspaceId, organizationId: otherOrganizationId, name: 'Outro cliente' },
    });
    expect(
      (
        await message(ticket.id, 'CUSTOMER_MESSAGE', 'Registro.', randomUUID(), {
          contactId: other.id,
        })
      ).statusCode,
    ).toBe(409);
    await db.contact.update({ where: { id: contactId }, data: { status: 'INACTIVE' } });
    try {
      expect(
        (await message(ticket.id, 'CUSTOMER_MESSAGE', 'Registro.', randomUUID(), { contactId }))
          .statusCode,
      ).toBe(409);
    } finally {
      await db.contact.update({ where: { id: contactId }, data: { status: 'ACTIVE' } });
    }
  });

  it('enforces prerequisites, reasons, exclusive lifecycle commands and no-op updates', async () => {
    const ticket = await create({ priority: null, assignedToUserId: null });
    expect(ticket.version).toBe(0);
    await transition(ticket.id, 'TRIAGE');
    expect(
      (await send(ticket.id, 'transitions', { toStatus: 'IN_PROGRESS', expectedVersion: 1 })).json()
        .error.code,
    ).toBe('TICKET_REQUIREMENTS_MISSING');
    const patch = (payload: object) =>
      app.inject({ method: 'PATCH', url: `/tickets/${ticket.id}`, headers: headers(), payload });
    const beforeNoop = await read(ticket.id);
    await patch({ subject: ticket.subject, priority: null });
    await send(ticket.id, 'assign', { userId: null });
    expect((await read(ticket.id)).version).toBe(beforeNoop.version);
    await patch({ subject: 'Assunto atualizado', priority: 'HIGH' });
    expect((await read(ticket.id)).version).toBe(beforeNoop.version + 1);
    await send(ticket.id, 'assign', { userId: ids.SUPPORT });
    await transition(ticket.id, 'IN_PROGRESS');
    expect((await patch({ priority: null })).statusCode).toBe(409);
    expect((await send(ticket.id, 'assign', { userId: null })).statusCode).toBe(409);
    const current = await read(ticket.id);
    expect(
      (
        await send(ticket.id, 'transitions', {
          toStatus: 'WAITING_CUSTOMER',
          expectedVersion: current.version,
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await send(ticket.id, 'transitions', {
          toStatus: 'RESOLVED',
          expectedVersion: current.version,
        })
      ).statusCode,
    ).toBe(409);
    expect(
      (
        await send(ticket.id, 'transitions', {
          toStatus: 'ESCALATED',
          expectedVersion: current.version,
        })
      ).json().error.code,
    ).toBe('TICKET_ESCALATION_UNAVAILABLE');
    expect((await patch({ status: 'CLOSED' })).statusCode).toBe(400);
    expect((await read(ticket.id)).status).toBe('IN_PROGRESS');
  });

  it('only customer messages resume waiting and append a linked state event atomically', async () => {
    const ticket = await inProgress();
    await transition(ticket.id, 'WAITING_CUSTOMER', 'Aguardando evidências.');
    await message(ticket.id);
    await message(ticket.id, 'PUBLIC_REPLY', 'Pode enviar as evidências?');
    expect((await read(ticket.id)).status).toBe('WAITING_CUSTOMER');
    const before = await read(ticket.id);
    const reply = await message(
      ticket.id,
      'CUSTOMER_MESSAGE',
      'Enviei as evidências.',
      randomUUID(),
      { contactId },
    );
    expect(reply.statusCode).toBe(201);
    const after = await read(ticket.id);
    expect(after.status).toBe('IN_PROGRESS');
    expect(after.version).toBe(before.version + 1);
    expect(after.timelineSequence).toBe(before.timelineSequence + 2);
    const event = await db.ticketEvent.findFirstOrThrow({
      where: { ticketId: ticket.id, sequence: after.timelineSequence },
    });
    expect(event.payload).toMatchObject({
      causedByMessageId: reply.json().message.id,
      before: { status: 'WAITING_CUSTOMER' },
      after: { status: 'IN_PROGRESS' },
    });
  });

  it('refuses to start with an inactive assignee and retains concurrent classification, assignment and notes', async () => {
    const ticket = await create({ assignedToUserId: ids.MANAGER });
    await transition(ticket.id, 'TRIAGE');
    await db.workspaceMembership.update({
      where: { userId_workspaceId: { userId: ids.MANAGER!, workspaceId } },
      data: { status: 'DISABLED' },
    });
    try {
      expect(
        (
          await send(ticket.id, 'transitions', { toStatus: 'IN_PROGRESS', expectedVersion: 1 })
        ).json().error.code,
      ).toBe('TICKET_ASSIGNEE_NOT_FOUND');
    } finally {
      await db.workspaceMembership.update({
        where: { userId_workspaceId: { userId: ids.MANAGER!, workspaceId } },
        data: { status: 'ACTIVE' },
      });
    }
    const before = await read(ticket.id);
    const results = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: `/tickets/${ticket.id}`,
        headers: headers(),
        payload: { subject: 'Classificação concorrente', priority: 'LOW' },
      }),
      send(ticket.id, 'assign', { userId: ids.ADMIN }),
      message(ticket.id, 'INTERNAL_NOTE', 'Nota concorrente.'),
    ]);
    expect(results.map((result) => result.statusCode)).toEqual([200, 200, 201]);
    const after = await read(ticket.id);
    expect(after).toMatchObject({
      subject: 'Classificação concorrente',
      priority: 'LOW',
      assignedToUserId: ids.ADMIN,
      version: before.version + 3,
      timelineSequence: before.timelineSequence + 4,
    });
    const events = await db.ticketEvent.findMany({
      where: { workspaceId, ticketId: ticket.id },
      orderBy: { sequence: 'asc' },
    });
    expect(events.map((event) => event.sequence)).toEqual(
      Array.from({ length: after.timelineSequence }, (_, index) => index + 1),
    );
  });

  it('resolves, closes and reopens with preserved history, dates and replay after closing', async () => {
    const ticket = await inProgress();
    const key = randomUUID();
    const first = await message(ticket.id, 'PUBLIC_REPLY', 'Resposta já registrada.', key);
    const current = await read(ticket.id);
    expect(
      (
        await send(ticket.id, 'resolve', {
          expectedVersion: current.version,
          summary: 'Corrigida a configuração.',
        })
      ).json().error.code,
    ).toBe('TICKET_RESOLUTION_INCOMPLETE');
    expect(
      (
        await send(ticket.id, 'resolve', {
          expectedVersion: current.version,
          summary: 'curto',
          cause: 'CONFIGURATION',
        })
      ).statusCode,
    ).toBe(400);
    const resolved = await send(ticket.id, 'resolve', {
      expectedVersion: current.version,
      summary: 'Corrigida a configuração.',
      cause: 'CONFIGURATION',
    });
    expect(resolved.statusCode, resolved.body).toBe(200);
    expect(resolved.json().resolvedAt).toBeTruthy();
    expect((await message(ticket.id)).statusCode).toBe(201);
    expect((await message(ticket.id, 'PUBLIC_REPLY')).statusCode).toBe(409);
    const closed = await send(ticket.id, 'close', {
      expectedVersion: (await read(ticket.id)).version,
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json().closedAt).toBeTruthy();
    expect((await message(ticket.id)).json().error.code).toBe('TICKET_CLOSED');
    const replay = await message(ticket.id, 'PUBLIC_REPLY', 'Resposta já registrada.', key);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().message.id).toBe(first.json().message.id);
    expect(
      (
        await send(ticket.id, 'reopen', {
          expectedVersion: closed.json().version,
          reason: 'Erro voltou.',
        })
      ).statusCode,
    ).toBe(403);
    const reopened = await send(
      ticket.id,
      'reopen',
      { expectedVersion: closed.json().version, reason: 'Erro voltou.' },
      'ADMIN',
    );
    expect(reopened.statusCode).toBe(200);
    expect(reopened.json()).toMatchObject({
      status: 'TRIAGE',
      resolvedAt: null,
      closedAt: null,
      resolutionSummary: null,
      resolutionCause: null,
      reopenCount: 1,
      firstResponseAt: current.firstResponseAt,
    });
    expect(reopened.json().lastReopenedAt).toBeTruthy();
    const resolution = await db.ticketEvent.findFirstOrThrow({
      where: { ticketId: ticket.id, type: 'TICKET_RESOLVED' },
    });
    expect(resolution.payload).toMatchObject({
      after: { resolutionSummary: 'Corrigida a configuração.', resolutionCause: 'CONFIGURATION' },
    });
  });

  it('permits support reopening a resolved question without a mandatory cause and restricts legacy recovery', async () => {
    const ticket = await inProgress({ type: 'QUESTION' });
    const resolution = await send(ticket.id, 'resolve', {
      expectedVersion: ticket.version,
      summary: 'Procedimento esclarecido.',
    });
    expect(resolution.statusCode).toBe(200);
    const reopened = await send(ticket.id, 'reopen', {
      expectedVersion: resolution.json().version,
      reason: 'Nova dúvida no mesmo fluxo.',
    });
    expect(reopened.statusCode).toBe(200);
    await db.ticket.update({ where: { id: ticket.id }, data: { status: 'ESCALATED' } });
    expect((await message(ticket.id)).statusCode).toBe(409);
    expect(
      (
        await send(ticket.id, 'transitions', {
          expectedVersion: reopened.json().version,
          toStatus: 'TRIAGE',
          reason: 'Recuperação do legado.',
        })
      ).statusCode,
    ).toBe(403);
    const recovered = await send(
      ticket.id,
      'transitions',
      {
        expectedVersion: reopened.json().version,
        toStatus: 'TRIAGE',
        reason: 'Recuperação do legado.',
      },
      'MANAGER',
    );
    expect(recovered.statusCode).toBe(200);
  });

  it('serves stable cursor pages and excludes all internal information from public projections', async () => {
    const ticket = await create();
    await message(ticket.id, 'PUBLIC_REPLY', 'Primeira pública.');
    await message(ticket.id, 'INTERNAL_NOTE', 'Segredo operacional.');
    await message(ticket.id, 'CUSTOMER_MESSAGE', 'Retorno público.');
    const timeline = (params: string) =>
      app.inject({
        method: 'GET',
        url: `/tickets/${ticket.id}/timeline?${params}`,
        headers: headers(),
      });
    const first = (await timeline('audience=PUBLIC&limit=1')).json();
    expect(first.items).toHaveLength(1);
    expect(first.pagination.hasMore).toBe(true);
    const serialized = JSON.stringify(first);
    for (const forbidden of [
      'sequence',
      'payload',
      'actor',
      'ipAddress',
      'sourceAuditLogId',
      'Segredo operacional',
    ])
      expect(serialized).not.toContain(forbidden);
    await message(ticket.id, 'PUBLIC_REPLY', 'Nova durante paginação.');
    const older = (
      await timeline(`audience=PUBLIC&limit=1&before=${first.pagination.before}`)
    ).json();
    expect(older.items[0].message.content).toBe('Primeira pública.');
    expect(older.pagination).toEqual({ hasMore: false, before: null });
    const internal = await db.ticketEvent.findFirstOrThrow({
      where: { ticketId: ticket.id, message: { is: { kind: 'INTERNAL_NOTE' } } },
    });
    expect((await timeline(`audience=PUBLIC&before=${internal.id}`)).statusCode).toBe(400);
    const other = await create();
    const otherEvent = await db.ticketEvent.findFirstOrThrow({ where: { ticketId: other.id } });
    expect((await timeline(`before=${otherEvent.id}`)).statusCode).toBe(400);
    const privatePage = (await timeline('limit=100')).json();
    expect(privatePage.items.map((item: { sequence: number }) => item.sequence)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect((await timeline('limit=101')).statusCode).toBe(400);
  });

  it('blocks anonymous access, analyst writes, foreign tickets and stale workspace headers', async () => {
    const ticket = await create();
    expect(
      (await app.inject({ method: 'GET', url: `/tickets/${ticket.id}/timeline` })).statusCode,
    ).toBe(401);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/tickets/${ticket.id}/timeline`,
          headers: headers('ANALYST'),
        })
      ).statusCode,
    ).toBe(200);
    const routes: Array<[string, object]> = [
      ['messages', { kind: 'INTERNAL_NOTE', content: 'Nota.', clientMessageId: randomUUID() }],
      ['transitions', { toStatus: 'TRIAGE', expectedVersion: 0 }],
      ['resolve', { expectedVersion: 0, summary: 'Resumo de resolução.' }],
      ['close', { expectedVersion: 0 }],
      ['reopen', { expectedVersion: 0, reason: 'Reabrir chamado.' }],
    ];
    for (const [endpoint, payload] of routes) {
      expect((await send(ticket.id, endpoint, payload, 'ANALYST')).statusCode).toBe(403);
      expect((await send(outsideTicketId, endpoint, payload, 'ADMIN')).statusCode).toBe(404);
    }
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `/tickets/${outsideTicketId}/timeline`,
          headers: headers('ADMIN'),
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/tickets/${ticket.id}/messages`,
          headers: { ...headers(), 'x-workspace-id': outsideWorkspaceId },
          payload: {
            kind: 'INTERNAL_NOTE',
            content: 'Outro contexto.',
            clientMessageId: randomUUID(),
          },
        })
      ).json().error.code,
    ).toBe('WORKSPACE_CHANGED');
  });

  it('serializes simultaneous commands, reports stale versions and deduplicates simultaneous sends', async () => {
    const ticket = await create();
    const results = await Promise.all([
      send(ticket.id, 'transitions', { toStatus: 'TRIAGE', expectedVersion: 0 }),
      send(ticket.id, 'transitions', { toStatus: 'TRIAGE', expectedVersion: 0 }),
    ]);
    expect(results.map((result) => result.statusCode).sort()).toEqual([200, 409]);
    expect(results.find((result) => result.statusCode === 409)!.json().error.code).toBe(
      'TICKET_VERSION_CONFLICT',
    );
    const key = randomUUID();
    const messages = await Promise.all([
      message(ticket.id, 'INTERNAL_NOTE', 'Uma vez.', key),
      message(ticket.id, 'INTERNAL_NOTE', 'Uma vez.', key),
    ]);
    expect(messages.map((result) => result.statusCode).sort()).toEqual([200, 201]);
    expect(messages[0]!.json().message.id).toBe(messages[1]!.json().message.id);
    const events = await db.ticketEvent.findMany({
      where: { workspaceId, ticketId: ticket.id },
      orderBy: { sequence: 'asc' },
    });
    expect(events.map((event) => event.sequence)).toEqual([1, 2, 3]);
    expect((await read(ticket.id)).version).toBe(2);
  });

  it('rolls back messages, state, sequence and events if audit persistence fails', async () => {
    const ticket = await inProgress();
    await transition(ticket.id, 'WAITING_CUSTOMER', 'Aguardando retorno.');
    const before = await read(ticket.id);
    const beforeState = await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } });
    const functionName = `reject_audit_${randomUUID().replaceAll('-', '')}`;
    // Only this synthetic ticket is affected; exercise a real database failure after event creation.
    await db.$executeRawUnsafe(
      `CREATE FUNCTION "${functionName}"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."entityId" = '${ticket.id}' AND NEW."action" = 'MESSAGE_CREATED' THEN RAISE EXCEPTION 'injected audit failure'; END IF; RETURN NEW; END $$`,
    );
    await db.$executeRawUnsafe(
      `CREATE TRIGGER "${functionName}" BEFORE INSERT ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION "${functionName}"()`,
    );
    try {
      const response = await message(ticket.id, 'CUSTOMER_MESSAGE', 'Retorno que deve falhar.');
      expect(response.statusCode).toBe(500);
      expect(await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } })).toEqual(beforeState);
      expect(await db.ticketMessage.count({ where: { ticketId: ticket.id } })).toBe(0);
      expect(await db.ticketEvent.count({ where: { ticketId: ticket.id } })).toBe(
        before.timelineSequence,
      );
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER "${functionName}" ON "AuditLog"`);
      await db.$executeRawUnsafe(`DROP FUNCTION "${functionName}"()`);
    }
  });

  it('enforces composite foreign keys even when bypassing the API', async () => {
    const ticket = await create();
    const data = {
      workspaceId,
      ticketId: ticket.id,
      kind: 'CUSTOMER_MESSAGE' as const,
      content: 'Fixture',
      recordedByUserId: ids.ADMIN!,
      recordedByName: 'Admin',
      clientMessageId: randomUUID(),
    };
    await expect(
      db.ticketMessage.create({ data: { ...data, ticketId: outsideTicketId } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    await expect(
      db.ticketMessage.create({ data: { ...data, contactId: outsideContactId } }),
    ).rejects.toMatchObject({ code: 'P2003' });
    const another = await create();
    const otherMessage = await message(another.id);
    await expect(
      db.ticketEvent.create({
        data: {
          workspaceId,
          ticketId: ticket.id,
          type: 'MESSAGE_CREATED',
          sequence: 99,
          messageId: otherMessage.json().message.id,
          payload: { schemaVersion: 1 },
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
    // No message/event editing routes exist.
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/tickets/${ticket.id}/messages/${randomUUID()}`,
          headers: headers('ADMIN'),
        })
      ).statusCode,
    ).toBe(404);
    expect(await db.$queryRaw(Prisma.sql`SELECT 1`)).toBeTruthy();
  });
});
