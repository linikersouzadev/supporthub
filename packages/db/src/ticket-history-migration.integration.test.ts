import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { assertTestDatabaseUrl } from './test-database.js';

const url = process.env.TEST_DATABASE_URL;
if (url) assertTestDatabaseUrl(url);
const integration = url ? describe : describe.skip;

integration('Prompt 05 migration of populated legacy tickets', () => {
  it('imports only trustworthy scoped audits, preserves baseline data and initializes gaps honestly', async () => {
    const client = new pg.Client({ connectionString: url });
    const schema = `migration_${randomUUID().replaceAll('-', '')}`;
    const workspaceId = randomUUID(),
      outsideId = randomUUID(),
      userId = randomUUID(),
      organizationId = randomUUID();
    const ticketId = randomUUID(),
      emptyTicketId = randomUUID(),
      invalidTicketId = randomUUID();
    const auditId = randomUUID(),
      priorityAuditId = randomUUID();
    await client.connect();
    try {
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET search_path TO "${schema}"`);
      const directory = new URL('../prisma/migrations/', import.meta.url);
      const migrations = (await readdir(directory)).filter((name) => /^\d/.test(name)).sort();
      for (const name of migrations.filter(
        (name) => name < '20260916170000_add_ticket_conversation_workflow',
      )) {
        await client.query(await readFile(new URL(`${name}/migration.sql`, directory), 'utf8'));
      }
      await client.query(
        'INSERT INTO "Workspace" (id,name,slug,"updatedAt") VALUES ($1,$2,$3,now()),($4,$5,$6,now())',
        [workspaceId, 'A', `a-${schema}`, outsideId, 'B', `b-${schema}`],
      );
      await client.query(
        'INSERT INTO "User" (id,name,email,"passwordHash","updatedAt") VALUES ($1,$2,$3,$4,now())',
        [userId, 'Nome atual do autor', `${schema}@example.test`, 'not-a-login-password'],
      );
      await client.query(
        'INSERT INTO "Organization" (id,"workspaceId",name,"updatedAt") VALUES ($1,$2,$3,now())',
        [organizationId, workspaceId, 'Cliente legado'],
      );
      for (const [index, id] of [ticketId, emptyTicketId, invalidTicketId].entries()) {
        await client.query(
          `INSERT INTO "Ticket" (id,"workspaceId",number,"organizationId","createdByUserId",type,channel,subject,description,priority,status,"createdAt","updatedAt") VALUES ($1,$2,$3,$4,$5,'ERROR','EMAIL','Legado preservado','Descrição original','HIGH','NEW','2025-01-01','2025-02-01')`,
          [id, workspaceId, index + 1, organizationId, userId],
        );
      }
      await client.query(
        'INSERT INTO "WorkspaceTicketCounter" ("workspaceId","lastNumber") VALUES ($1,3)',
        [workspaceId],
      );
      const snapshot = {
        subject: 'Legado preservado',
        type: 'ERROR',
        channel: 'EMAIL',
        priority: 'LOW',
        status: 'NEW',
        organizationId,
        projectId: null,
        contactId: null,
        assignedToUserId: null,
      };
      const insertAudit = (
        id: string,
        ws: string,
        ticket: string,
        action: string,
        before: unknown,
        after: unknown,
        at: string,
      ) =>
        client.query(
          'INSERT INTO "AuditLog" (id,"workspaceId","actorUserId",action,"entityType","entityId","before","after","metadata","createdAt") VALUES ($1,$2,$3,$4,\'Ticket\',$5,$6,$7,$8,$9)',
          [
            id,
            ws,
            userId,
            action,
            ticket,
            before,
            after,
            { ipAddress: 'private-ip', token: 'never-copy-this' },
            at,
          ],
        );
      await insertAudit(
        auditId,
        workspaceId,
        ticketId,
        'TICKET_CREATED',
        null,
        { ...snapshot, unknownPrivate: 'never-copy-this' },
        '2025-01-01T10:00:00Z',
      );
      await insertAudit(
        priorityAuditId,
        workspaceId,
        ticketId,
        'TICKET_PRIORITY_CHANGED',
        { priority: 'LOW' },
        { priority: 'HIGH' },
        '2025-02-01T10:00:00Z',
      );
      await insertAudit(
        randomUUID(),
        outsideId,
        ticketId,
        'TICKET_UPDATED',
        snapshot,
        { ...snapshot, subject: 'Fora do Workspace' },
        '2025-02-02T10:00:00Z',
      );
      await insertAudit(
        randomUUID(),
        workspaceId,
        invalidTicketId,
        'TICKET_CREATED',
        null,
        { status: 'inventado' },
        '2025-01-01T10:00:00Z',
      );
      const previous = (
        await client.query(
          'SELECT id,number,subject,description,status,"createdAt","updatedAt" FROM "Ticket" ORDER BY id',
        )
      ).rows;
      const sql = await readFile(
        new URL('20260916170000_add_ticket_conversation_workflow/migration.sql', directory),
        'utf8',
      );
      await client.query(sql);
      const events = (
        await client.query('SELECT * FROM "TicketEvent" WHERE "ticketId"=$1 ORDER BY sequence', [
          ticketId,
        ])
      ).rows;
      expect(events.map((event) => event.type)).toEqual([
        'TICKET_CREATED',
        'TICKET_PRIORITY_CHANGED',
        'TICKET_HISTORY_INITIALIZED',
      ]);
      expect(events.map((event) => event.sequence)).toEqual([1, 2, 3]);
      expect(events[0].sourceAuditLogId).toBe(auditId);
      expect(events[0].occurredAt.toISOString()).toBe('2025-01-01T10:00:00.000Z');
      expect(events[0].actorName).toBe('Nome atual do autor');
      expect(events[0].payload.origin).toBe('LEGACY_AUDIT');
      expect(JSON.stringify(events)).not.toContain('never-copy-this');
      expect(JSON.stringify(events)).not.toContain('Fora do Workspace');
      expect(events[2].payload).toMatchObject({
        origin: 'LEGACY_BASELINE',
        creationRecovered: true,
        importedEvents: 2,
        after: { priority: 'HIGH' },
      });
      const gaps = (
        await client.query('SELECT type,payload FROM "TicketEvent" WHERE "ticketId" IN ($1,$2)', [
          emptyTicketId,
          invalidTicketId,
        ])
      ).rows;
      expect(gaps).toHaveLength(2);
      for (const gap of gaps)
        expect(gap).toMatchObject({
          type: 'TICKET_HISTORY_INITIALIZED',
          payload: { creationRecovered: false, importedEvents: 0 },
        });
      expect(gaps.some((gap) => gap.payload.skippedEvents === 1)).toBe(true);
      const current = (
        await client.query(
          'SELECT id,number,subject,description,status,"createdAt","updatedAt" FROM "Ticket" ORDER BY id',
        )
      ).rows;
      expect(current).toEqual(previous);
      const fields = (
        await client.query(
          'SELECT version,"timelineSequence","firstResponseAt","resolvedAt","closedAt","reopenCount" FROM "Ticket" WHERE id=$1',
          [ticketId],
        )
      ).rows[0];
      expect(fields).toEqual({
        version: 0,
        timelineSequence: 3,
        firstResponseAt: null,
        resolvedAt: null,
        closedAt: null,
        reopenCount: 0,
      });
      expect(
        (
          await client.query(
            'SELECT "lastNumber" FROM "WorkspaceTicketCounter" WHERE "workspaceId"=$1',
            [workspaceId],
          )
        ).rows[0].lastNumber,
      ).toBe(3);
      // Read-only use never lazily imports a second history; uniqueness protects audit provenance.
      await expect(
        client.query(
          'INSERT INTO "TicketEvent" SELECT * FROM "TicketEvent" WHERE "sourceAuditLogId"=$1',
          [auditId],
        ),
      ).rejects.toMatchObject({ code: '23505' });
      expect(
        (
          await client.query('SELECT count(*)::int AS n FROM "TicketEvent" WHERE "ticketId"=$1', [
            ticketId,
          ])
        ).rows[0].n,
      ).toBe(3);
    } finally {
      await client.query('ROLLBACK');
      await client.query('SET search_path TO public');
      await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await client.end();
    }
  }, 30_000);
});
