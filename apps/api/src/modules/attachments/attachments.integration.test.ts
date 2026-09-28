import { randomUUID } from 'node:crypto';
import { assertTestDatabaseUrl, createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app/build-app.js';
import { loadConfig } from '../../config/env.js';
import { hashPassword } from '../auth/password.service.js';
import type { ObjectStorage } from './object-storage.js';
import { cleanupAttachments, failUpload } from './attachment.service.js';
import { storageUnavailable } from './storage.config.js';

const url = process.env.TEST_DATABASE_URL;
if (url) assertTestDatabaseUrl(url);
if (process.env.REQUIRE_ATTACHMENT_INTEGRATION === 'true' && !url)
  throw new Error('TEST_DATABASE_URL is required.');
const integration = url ? describe : describe.skip;
class ControlledStorage implements ObjectStorage {
  bucket = 'supporthub-test';
  objects = new Map<string, Buffer>();
  writes = 0;
  fail = false;
  beforePut: (() => Promise<void>) | null = null;
  async check() {
    if (this.fail) throw storageUnavailable();
  }
  async put(key: string, bytes: Buffer) {
    this.writes++;
    if (this.beforePut) await this.beforePut();
    await this.check();
    this.objects.set(key, bytes);
  }
  async remove(key: string) {
    await this.check();
    this.objects.delete(key);
  }
  async exists(key: string) {
    await this.check();
    return this.objects.has(key);
  }
  downloadUrl() {
    return {
      url: 'http://storage.example.test/temporary',
      expiresAt: new Date(Date.now() + 60000),
    };
  }
}

integration('Block 06 attachment transactions and API isolation (controlled storage)', () => {
  const db = createDatabaseClient(url!);
  const storage = new ControlledStorage();
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: url!,
    WEB_ORIGIN: 'http://localhost:5173',
    LOGIN_RATE_LIMIT_MAX: '100',
  });
  const suffix = randomUUID();
  const cookies: Record<string, string> = {};
  const users: Record<string, string> = {};
  let app: Awaited<ReturnType<typeof buildApp>>;
  let ws = '';
  let outsideWs = '';
  let org = '';
  let outsideTicket = '';
  let ticketId = '';
  beforeAll(async () => {
    ws = (
      await db.workspace.create({ data: { name: 'Attachments A', slug: `attachments-${suffix}` } })
    ).id;
    outsideWs = (
      await db.workspace.create({
        data: { name: 'Attachments B', slug: `attachments-b-${suffix}` },
      })
    ).id;
    org = (await db.organization.create({ data: { workspaceId: ws, name: 'Cliente A' } })).id;
    const outsideOrg = (
      await db.organization.create({ data: { workspaceId: outsideWs, name: 'Cliente B' } })
    ).id;
    app = await buildApp({
      config,
      databaseClient: db,
      database: { check: async () => undefined },
      objectStorage: storage,
    });
    for (const role of ['ADMIN', 'SUPPORT', 'ANALYST'] as const) {
      const email = `${role.toLowerCase()}-${suffix}@example.test`;
      users[role] = (
        await db.user.create({
          data: {
            name: `Attachment ${role}`,
            email,
            passwordHash: await hashPassword('fixture-pass'),
          },
        })
      ).id;
      await db.workspaceMembership.create({
        data: { workspaceId: ws, userId: users[role]!, role },
      });
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email, password: 'fixture-pass' },
      });
      expect(login.statusCode, login.body).toBe(200);
      const cookie = login.headers['set-cookie'];
      cookies[role] = Array.isArray(cookie) ? cookie[0]! : cookie!;
    }
    outsideTicket = (
      await db.ticket.create({
        data: {
          workspaceId: outsideWs,
          organizationId: outsideOrg,
          createdByUserId: users.ADMIN!,
          number: 1,
          type: 'QUESTION',
          channel: 'OTHER',
          subject: 'Outside',
          description: 'Outside',
        },
      })
    ).id;
  }, 30000);
  beforeEach(async () => {
    if (app) await app.close();
    storage.fail = false;
    storage.beforePut = null;
    app = await buildApp({
      config,
      databaseClient: db,
      database: { check: async () => undefined },
      objectStorage: storage,
    });
    const created = await app.inject({
      method: 'POST',
      url: '/tickets',
      headers: headers(),
      payload: {
        organizationId: org,
        type: 'QUESTION',
        channel: 'OTHER',
        subject: 'Anexos de teste',
        description: 'Atendimento com evidência.',
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    ticketId = created.json().id;
  });
  afterAll(async () => {
    if (app) await app.close();
    const workspaces = [ws, outsideWs].filter(Boolean);
    const ids = Object.values(users);
    await db.attachment.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.ticketEvent.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.ticketMessage.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.ticket.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspaceTicketCounter.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.auditLog.deleteMany({
      where: { OR: [{ workspaceId: { in: workspaces } }, { actorUserId: { in: ids } }] },
    });
    await db.organization.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.session.deleteMany({ where: { userId: { in: ids } } });
    await db.workspaceMembership.deleteMany({ where: { workspaceId: { in: workspaces } } });
    await db.workspace.deleteMany({ where: { id: { in: workspaces } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await disconnectDatabase(db);
  });
  function headers(role = 'SUPPORT') {
    return { cookie: cookies[role]!, origin: config.WEB_ORIGIN, 'x-workspace-id': ws };
  }
  async function upload(
    options: {
      kind?: string;
      key?: string;
      content?: string;
      name?: string;
      mime?: string;
      role?: string;
      ticket?: string;
      raw?: Buffer;
    } = {},
  ) {
    const form = new FormData();
    form.append(
      'file',
      new Blob(
        [new Uint8Array(options.raw ?? Buffer.from(options.content ?? 'Log do atendimento\n'))],
        { type: options.mime ?? 'text/plain' },
      ),
      options.name ?? 'diagnóstico.log',
    );
    const request = new Request('http://test.invalid', { method: 'POST', body: form });
    return app.inject({
      method: 'POST',
      url: `/tickets/${options.ticket ?? ticketId}/attachments?kind=${options.kind ?? 'INTERNAL_NOTE'}&clientUploadId=${options.key ?? randomUUID()}`,
      headers: { ...headers(options.role), 'content-type': request.headers.get('content-type')! },
      payload: Buffer.from(await request.arrayBuffer()),
    });
  }
  async function uploaded(options: Parameters<typeof upload>[0] = {}) {
    const response = await upload(options);
    expect(response.statusCode, response.body).toBe(201);
    return response.json().attachment.id as string;
  }
  function message(ids: string[], kind = 'INTERNAL_NOTE', key = randomUUID(), role = 'SUPPORT') {
    return app.inject({
      method: 'POST',
      url: `/tickets/${ticketId}/messages`,
      headers: headers(role),
      payload: {
        kind,
        content: 'Evidência do atendimento.',
        clientMessageId: key,
        attachmentIds: ids,
      },
    });
  }

  it('publishes files atomically with a message and keeps staging out of history', async () => {
    const before = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
    const id = await uploaded();
    const staged = await db.attachment.findUniqueOrThrow({ where: { id } });
    expect(storage.objects.get(staged.objectKey)?.toString()).toBe('Log do atendimento\n');
    expect((await db.ticket.findUniqueOrThrow({ where: { id: ticketId } })).version).toBe(
      before.version,
    );
    expect(
      (await app.inject({ url: `/tickets/${ticketId}/attachments`, headers: headers() })).json()
        .items,
    ).toEqual([]);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/tickets/${ticketId}/attachments/${id}/download-url`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(404);
    const sent = await message([id]);
    expect(sent.statusCode, sent.body).toBe(201);
    expect(sent.json().message.attachments[0].id).toBe(id);
    expect(sent.body).not.toContain('objectKey');
    const timeline = await app.inject({ url: `/tickets/${ticketId}/timeline`, headers: headers() });
    expect(timeline.body).toContain(id);
    const current = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
    expect(current.version).toBe(before.version + 1);
    expect(current.firstResponseAt).toBeNull();
    const audit = await db.auditLog.findMany({ where: { entityId: id }, select: { action: true } });
    expect(audit.map((x) => x.action).sort()).toEqual([
      'ATTACHMENT_ATTACHED',
      'ATTACHMENT_UPLOADED',
    ]);
    // Compensation must never remove already confirmed evidence.
    await failUpload(db, storage, { attachment: staged, replay: false });
    expect(storage.objects.has(staged.objectKey)).toBe(true);
  });
  it('keeps public projections, cursor, URLs and tenant boundaries consistent', async () => {
    const internal = await uploaded();
    await message([internal]);
    const publicId = await uploaded({ kind: 'PUBLIC_REPLY', name: 'public.txt' });
    await message([publicId], 'PUBLIC_REPLY');
    const list = await app.inject({
      url: `/tickets/${ticketId}/attachments?audience=PUBLIC`,
      headers: headers(),
    });
    expect(list.body).toContain(publicId);
    expect(list.body).not.toContain(internal);
    expect(list.body).not.toContain('diagnóstico');
    const timeline = await app.inject({
      url: `/tickets/${ticketId}/timeline?audience=PUBLIC`,
      headers: headers(),
    });
    expect(timeline.body).not.toContain(internal);
    expect(timeline.body).toContain(publicId);
    expect(
      (
        await app.inject({
          url: `/tickets/${ticketId}/attachments?audience=PUBLIC&before=${internal}`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/tickets/${ticketId}/attachments/${internal}/download-url?audience=PUBLIC`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await app.inject({ url: `/tickets/${outsideTicket}/attachments`, headers: headers() }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/tickets/${outsideTicket}/attachments/${publicId}/download-url`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(404);
    expect((await upload({ ticket: outsideTicket })).statusCode).toBe(404);
    const download = await app.inject({
      method: 'POST',
      url: `/tickets/${ticketId}/attachments/${internal}/download-url`,
      headers: headers('ANALYST'),
    });
    expect(download.statusCode, download.body).toBe(200);
    expect(download.headers['cache-control']).toContain('no-store');
    expect(
      (
        await db.auditLog.findFirst({
          where: { entityId: internal, action: 'ATTACHMENT_DOWNLOAD_URL_ISSUED' },
        })
      )?.metadata,
    ).not.toHaveProperty('url');
  });
  it('replays uploads and messages without rewriting objects, including after closure', async () => {
    const key = randomUUID();
    const writes = storage.writes;
    const first = await upload({ key });
    const id = first.json().attachment.id as string;
    expect((await upload({ key })).statusCode).toBe(200);
    expect(storage.writes).toBe(writes + 1);
    expect((await upload({ key, content: 'outro conteúdo' })).statusCode).toBe(409);
    const second = await uploaded();
    const messageKey = randomUUID();
    const sent = await message([id, second], 'INTERNAL_NOTE', messageKey);
    expect(sent.statusCode).toBe(201);
    await db.ticket.update({ where: { id: ticketId }, data: { status: 'CLOSED' } });
    expect((await upload({ key })).statusCode).toBe(200);
    const replay = await message([second, id], 'INTERNAL_NOTE', messageKey);
    expect(replay.statusCode, replay.body).toBe(200);
    expect(replay.json().message.id).toBe(sent.json().message.id);
    expect((await message([], 'INTERNAL_NOTE', messageKey)).statusCode).toBe(409);
    expect(await db.attachment.count({ where: { ticketId, state: 'ATTACHED' } })).toBe(2);
  });
  it('enforces actor, modality, state and read-only permissions on the server', async () => {
    expect((await upload({ role: 'ANALYST' })).statusCode).toBe(403);
    const id = await uploaded();
    expect((await message([id], 'PUBLIC_REPLY')).statusCode).toBe(409);
    expect((await message([id], 'INTERNAL_NOTE', randomUUID(), 'ADMIN')).statusCode).toBe(409);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/tickets/${ticketId}/attachments/${id}`,
          headers: headers('ADMIN'),
        })
      ).statusCode,
    ).toBe(404);
    expect((await message([id, id])).statusCode).toBe(400);
    await db.ticket.update({ where: { id: ticketId }, data: { status: 'RESOLVED' } });
    expect((await upload({ kind: 'PUBLIC_REPLY' })).statusCode).toBe(409);
    expect((await upload()).statusCode).toBe(201);
    await db.ticket.update({ where: { id: ticketId }, data: { status: 'CLOSED' } });
    expect((await upload()).statusCode).toBe(409);
    expect((await message([id])).statusCode).toBe(409);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/tickets/${ticketId}/attachments/${id}`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(204);
  });
  it('rejects invalid bytes, huge bodies, and unauthorized requests before object writes', async () => {
    const writes = storage.writes;
    expect((await upload({ name: 'fake.png', mime: 'image/png' })).statusCode).toBe(415);
    expect((await upload({ raw: Buffer.alloc(0) })).statusCode).toBe(400);
    expect((await upload({ raw: Buffer.alloc(10 * 1024 * 1024 + 1, 'x') })).statusCode).toBe(413);
    const unauthorized = await app.inject({
      method: 'POST',
      url: `/tickets/${ticketId}/attachments?kind=INTERNAL_NOTE&clientUploadId=${randomUUID()}`,
      headers: { 'content-type': 'multipart/form-data; boundary=x' },
      payload: Buffer.from('bad'),
    });
    expect(unauthorized.statusCode).toBe(401);
    expect(storage.writes).toBe(writes);
    expect(await db.ticketMessage.count({ where: { ticketId } })).toBe(0);
  });
  it('cancels idempotently, cleans only eligible private objects, and rejects reusing a canceled key', async () => {
    const key = randomUUID();
    const id = await uploaded({ key });
    const row = await db.attachment.findUniqueOrThrow({ where: { id } });
    for (let i = 0; i < 2; i++)
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: `/tickets/${ticketId}/attachments/${id}`,
            headers: headers(),
          })
        ).statusCode,
      ).toBe(204);
    expect((await message([id])).statusCode).toBe(409);
    expect((await upload({ key })).statusCode).toBe(409);
    const dry = await cleanupAttachments(db, storage, false);
    expect(dry.candidates).toBeGreaterThan(0);
    expect(storage.objects.has(row.objectKey)).toBe(true);
    await cleanupAttachments(db, storage, true);
    expect(storage.objects.has(row.objectKey)).toBe(false);
    await cleanupAttachments(db, storage, true);
    expect(
      (await db.attachment.findUniqueOrThrow({ where: { id } })).objectDeletedAt,
    ).not.toBeNull();
  });
  it('rolls back the message, version, event and all associations on an audit failure', async () => {
    const id = await uploaded();
    const before = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
    const transaction = db.$transaction.bind(db);
    // Fail at the audit boundary after attachment association; the real DB transaction must roll back.
    const fault = vi.spyOn(db, '$transaction').mockImplementation((async (
      callback: Parameters<typeof transaction>[0],
    ) =>
      transaction(async (tx) => {
        const createAudit = tx.auditLog.create.bind(tx.auditLog);
        vi.spyOn(tx.auditLog, 'create').mockImplementation((args) => {
          if (args.data.action === 'ATTACHMENT_ATTACHED' && args.data.entityId === id)
            throw new Error('Injected audit persistence failure');
          return createAudit(args);
        });
        return callback(tx);
      })) as typeof db.$transaction);
    try {
      const sent = await message([id]);
      expect(sent.statusCode).toBe(500);
      expect((await db.attachment.findUniqueOrThrow({ where: { id } })).state).toBe('READY');
      expect(await db.ticketMessage.count({ where: { ticketId } })).toBe(0);
      const current = await db.ticket.findUniqueOrThrow({ where: { id: ticketId } });
      expect(current.version).toBe(before.version);
      expect(current.timelineSequence).toBe(before.timelineSequence);
    } finally {
      fault.mockRestore();
    }
  });
  it('revalidates live membership after the network write, leaving a retriable cleanup record', async () => {
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const began = new Promise<void>((resolve) => {
      started = resolve;
    });
    storage.beforePut = async () => {
      started();
      await gate;
    };
    const pending = upload();
    await began;
    await db.workspaceMembership.updateMany({
      where: { workspaceId: ws, userId: users.SUPPORT! },
      data: { role: 'ANALYST' },
    });
    release();
    try {
      expect((await pending).statusCode).toBe(403);
      const row = await db.attachment.findFirstOrThrow({ where: { ticketId } });
      expect(row.state).toBe('FAILED');
      expect(row.cleanupAfter).not.toBeNull();
      expect(await db.ticketMessage.count({ where: { ticketId } })).toBe(0);
    } finally {
      await db.workspaceMembership.updateMany({
        where: { workspaceId: ws, userId: users.SUPPORT! },
        data: { role: 'SUPPORT' },
      });
      storage.beforePut = null;
    }
  });
  it('resolves cancellation versus publication under the same ticket lock', async () => {
    const id = await uploaded();
    const row = await db.attachment.findUniqueOrThrow({ where: { id } });
    const [sent, canceled] = await Promise.all([
      message([id]),
      app.inject({
        method: 'DELETE',
        url: `/tickets/${ticketId}/attachments/${id}`,
        headers: headers(),
      }),
    ]);
    const current = await db.attachment.findUniqueOrThrow({ where: { id } });
    if (current.state === 'ATTACHED') {
      expect(sent.statusCode).toBe(201);
      expect(canceled.statusCode).toBe(409);
    } else {
      expect(current.state).toBe('CANCELED');
      expect(sent.statusCode).toBe(409);
      expect(canceled.statusCode).toBe(204);
    }
    await cleanupAttachments(db, storage, true);
    expect(storage.objects.has(row.objectKey)).toBe(current.state === 'ATTACHED');
  });
  it('reports storage failure, limits pending files, and preserves confirmed files during cleanup', async () => {
    storage.fail = true;
    expect((await upload()).statusCode).toBe(503);
    storage.fail = false;
    const ids = [];
    for (let i = 0; i < 10; i++) ids.push(await uploaded());
    expect((await upload()).statusCode).toBe(409);
    const sent = await message([ids[0]!]);
    expect(sent.statusCode).toBe(201);
    const confirmed = await db.attachment.findUniqueOrThrow({ where: { id: ids[0]! } });
    await db.attachment.updateMany({
      where: { ticketId, state: 'READY' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await cleanupAttachments(db, storage, true);
    expect(storage.objects.has(confirmed.objectKey)).toBe(true);
    expect((await message([ids[1]!])).statusCode).toBe(409);
    const readiness = await app.inject('/ready');
    expect(readiness.statusCode).toBe(200);
    storage.fail = true;
    expect((await app.inject('/ready')).statusCode).toBe(503);
    expect((await app.inject('/health')).statusCode).toBe(200);
    storage.fail = false;
  });
  it('enforces the pending quota under parallel requests and rejects more than 25 MiB atomically', async () => {
    for (let i = 0; i < 8; i++) await uploaded();
    const parallel = await Promise.all([upload(), upload(), upload(), upload()]);
    expect(parallel.map((x) => x.statusCode).sort()).toEqual([201, 201, 409, 409]);
    expect(await db.attachment.count({ where: { ticketId, state: 'READY' } })).toBe(10);
    await db.attachment.updateMany({
      where: { ticketId, state: 'READY' },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await cleanupAttachments(db, storage, true);
    const ids: string[] = [];
    for (let i = 0; i < 3; i++)
      ids.push(await uploaded({ raw: Buffer.alloc(9 * 1024 * 1024, 'x') }));
    expect((await message(ids)).statusCode).toBe(409);
    expect(await db.ticketMessage.count({ where: { ticketId } })).toBe(0);
    expect(await db.attachment.count({ where: { ticketId, state: 'READY' } })).toBe(3);
    expect((await message(ids.slice(0, 2))).statusCode).toBe(201);
  }, 20000);

  it('isolates two tickets in the same workspace and rejects new URLs and upload replays after access is removed', async () => {
    const key = randomUUID();
    const id = await uploaded({ key });
    const other = (
      await app.inject({
        method: 'POST',
        url: '/tickets',
        headers: headers(),
        payload: {
          organizationId: org,
          type: 'QUESTION',
          channel: 'OTHER',
          subject: 'Outro chamado',
          description: 'Contexto diferente.',
        },
      })
    ).json().id as string;
    const first = ticketId;
    ticketId = other;
    expect((await message([id])).statusCode).toBe(409);
    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/tickets/${other}/attachments/${id}`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: `/tickets/${other}/attachments/${id}/download-url`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(404);
    ticketId = first;
    expect((await message([id])).statusCode).toBe(201);
    await db.workspaceMembership.updateMany({
      where: { workspaceId: ws, userId: users.SUPPORT! },
      data: { status: 'DISABLED' },
    });
    try {
      expect((await upload({ key })).statusCode).toBe(409);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `/tickets/${ticketId}/attachments/${id}/download-url`,
            headers: headers(),
          })
        ).statusCode,
      ).toBe(409);
    } finally {
      await db.workspaceMembership.updateMany({
        where: { workspaceId: ws, userId: users.SUPPORT! },
        data: { status: 'ACTIVE' },
      });
      await db.session.updateMany({
        where: { userId: users.SUPPORT!, revokedAt: null },
        data: { activeWorkspaceId: ws },
      });
    }
  });

  it('rejects missing origin before receiving bytes and rate-limits invalid uploads too', async () => {
    const noOrigin = await app.inject({
      method: 'POST',
      url: `/tickets/${ticketId}/attachments?kind=INTERNAL_NOTE&clientUploadId=${randomUUID()}`,
      headers: {
        cookie: cookies.SUPPORT!,
        'content-type': 'multipart/form-data; boundary=x',
        'x-workspace-id': ws,
      },
      payload: Buffer.from('bad'),
    });
    expect(noOrigin.statusCode).toBe(403);
    for (let i = 0; i < 20; i++)
      expect((await upload({ name: 'forbidden.html' })).statusCode).toBe(415);
    const limited = await upload();
    expect(limited.statusCode).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
    expect(await db.ticketMessage.count({ where: { ticketId } })).toBe(0);
  });
  it('caps a chunked HTTP body without Content-Length before any object write', async () => {
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(10 * 1024 * 1024 + 32768).fill(120)]),
      'too-large.txt',
    );
    const encoded = new Request('http://test.invalid', { method: 'POST', body: form });
    const bytes = Buffer.from(await encoded.arrayBuffer());
    let offset = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= bytes.length) {
          controller.close();
          return;
        }
        controller.enqueue(bytes.subarray(offset, offset + 65536));
        offset += 65536;
      },
    });
    const writes = storage.writes;
    const request = new Request(
      `${address}/tickets/${ticketId}/attachments?kind=INTERNAL_NOTE&clientUploadId=${randomUUID()}`,
      {
        method: 'POST',
        headers: { ...headers(), 'content-type': encoded.headers.get('content-type')! },
        body,
        // Node requires duplex for streamed request bodies; browsers do not use this test transport.
        ...{ duplex: 'half' },
      },
    );
    expect(request.headers.has('content-length')).toBe(false);
    const response = await fetch(request);
    expect(response.status).toBe(413);
    await response.body?.cancel();
    expect(storage.writes).toBe(writes);
    expect(await db.ticketMessage.count({ where: { ticketId } })).toBe(0);
  });

  it('rejects upload replays and download issuance when the session expires', async () => {
    const key = randomUUID();
    const id = await uploaded({ key });
    await message([id]);
    const sessions = await db.session.findMany({
      where: { userId: users.SUPPORT!, revokedAt: null },
      select: { id: true, expiresAt: true },
    });
    await db.session.updateMany({
      where: { id: { in: sessions.map((x) => x.id) } },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    try {
      expect((await upload({ key })).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `/tickets/${ticketId}/attachments/${id}/download-url`,
            headers: headers(),
          })
        ).statusCode,
      ).toBe(401);
    } finally {
      for (const session of sessions)
        await db.session.update({
          where: { id: session.id },
          data: { expiresAt: session.expiresAt },
        });
    }
  });
});
