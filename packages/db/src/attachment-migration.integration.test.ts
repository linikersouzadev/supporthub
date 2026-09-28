import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { assertTestDatabaseUrl } from './test-database.js';

const url = process.env.TEST_DATABASE_URL;
if (url) assertTestDatabaseUrl(url);
if (process.env.REQUIRE_ATTACHMENT_INTEGRATION === 'true' && !url)
  throw new Error('TEST_DATABASE_URL is required.');
const integration = url ? describe : describe.skip;
integration('Block 06 migration over populated Block 05 history', () => {
  it('preserves legacy records and enforces attachment ownership and association constraints', async () => {
    const client = new pg.Client({ connectionString: url });
    const schema = `attachment_migration_${randomUUID().replaceAll('-', '')}`;
    const ws = randomUUID(),
      outside = randomUUID(),
      actor = randomUUID(),
      org = randomUUID();
    const ticket = randomUUID(),
      second = randomUUID(),
      message = randomUUID(),
      otherMessage = randomUUID(),
      attachment = randomUUID();
    await client.connect();
    try {
      await client.query(`CREATE SCHEMA "${schema}"`);
      await client.query(`SET search_path TO "${schema}"`);
      const directory = new URL('../prisma/migrations/', import.meta.url);
      const block6 = '20260924010000_add_ticket_attachments';
      for (const name of (await readdir(directory))
        .filter((x) => /^\d/.test(x) && x < block6)
        .sort())
        await client.query(await readFile(new URL(`${name}/migration.sql`, directory), 'utf8'));
      await client.query(
        'INSERT INTO "Workspace" (id,name,slug,"updatedAt") VALUES ($1,\'A\',$1,now()),($2,\'B\',$2,now())',
        [ws, outside],
      );
      await client.query(
        'INSERT INTO "User" (id,name,email,"passwordHash","updatedAt") VALUES ($1,\'Autor\',$2,\'fixture-not-for-login\',now())',
        [actor, `${schema}@example.test`],
      );
      await client.query(
        'INSERT INTO "Organization" (id,"workspaceId",name,"updatedAt") VALUES ($1,$2,\'Cliente\',now())',
        [org, ws],
      );
      for (const [index, id] of [ticket, second].entries())
        await client.query(
          `INSERT INTO "Ticket" (id,"workspaceId",number,"organizationId","createdByUserId",type,channel,subject,description,status,version,"timelineSequence","updatedAt") VALUES ($1,$2,$3,$4,$5,'QUESTION','EMAIL','Legado','Preservar','CLOSED',7,1,now())`,
          [id, ws, index + 1, org, actor],
        );
      for (const [id, parent] of [
        [message, ticket],
        [otherMessage, second],
      ])
        await client.query(
          `INSERT INTO "TicketMessage" (id,"workspaceId","ticketId",kind,content,"recordedByUserId","recordedByName","clientMessageId") VALUES ($1,$2,$3,'INTERNAL_NOTE','Registro anterior',$4,'Autor',$1)`,
          [id, ws, parent, actor],
        );
      await client.query(
        `INSERT INTO "TicketEvent" (id,"workspaceId","ticketId",sequence,type,"actorUserId","actorName",payload,"messageId") VALUES ($1,$2,$3,1,'MESSAGE_CREATED',$4,'Autor','{"schemaVersion":1,"origin":"LIVE","kind":"INTERNAL_NOTE"}',$5)`,
        [randomUUID(), ws, ticket, actor, message],
      );
      await client.query(
        'INSERT INTO "WorkspaceTicketCounter" ("workspaceId","lastNumber") VALUES ($1,2)',
        [ws],
      );
      const snapshot = async () => {
        const result: Record<string, unknown> = {};
        for (const table of ['Ticket', 'TicketMessage', 'TicketEvent', 'WorkspaceTicketCounter'])
          result[table] = (
            await client.query(
              `SELECT to_jsonb(t) AS value FROM "${table}" t ORDER BY to_jsonb(t)::text`,
            )
          ).rows;
        return result;
      };
      const before = await snapshot();
      await client.query(await readFile(new URL(`${block6}/migration.sql`, directory), 'utf8'));
      expect(await snapshot()).toEqual(before);
      expect(
        (await client.query('SELECT count(*)::int AS total FROM "Attachment"')).rows[0].total,
      ).toBe(0);
      const insert = (workspaceId: string, id: string) =>
        client.query(
          `INSERT INTO "Attachment" (id,"workspaceId","ticketId","uploadedByUserId","clientUploadId",kind,"objectKey",bucket,"expiresAt") VALUES ($1,$2,$3,$4,$1,'INTERNAL_NOTE',$1,'supporthub-test',now()+interval '1 day')`,
          [id, workspaceId, ticket, actor],
        );
      await expect(insert(outside, randomUUID())).rejects.toMatchObject({ code: '23503' });
      await insert(ws, attachment);
      await expect(
        client.query(`UPDATE "Attachment" SET state='READY' WHERE id=$1`, [attachment]),
      ).rejects.toMatchObject({ code: '23514' });
      await client.query(
        `UPDATE "Attachment" SET state='READY',name='evidence.txt',"mimeType"='text/plain',size=4,sha256=repeat('a',64),"completedAt"=now() WHERE id=$1`,
        [attachment],
      );
      await expect(
        client.query(
          `UPDATE "Attachment" SET state='ATTACHED',"messageId"=$2,"attachedAt"=now() WHERE id=$1`,
          [attachment, otherMessage],
        ),
      ).rejects.toMatchObject({ code: '23503' });
      await client.query(
        `UPDATE "Attachment" SET state='ATTACHED',"messageId"=$2,"attachedAt"=now() WHERE id=$1`,
        [attachment, message],
      );
      await expect(
        client.query('DELETE FROM "TicketMessage" WHERE id=$1', [message]),
      ).rejects.toMatchObject({ code: '23503' });
      expect(await snapshot()).toEqual(before);
    } finally {
      await client.query('ROLLBACK');
      await client.query('SET search_path TO public');
      await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await client.end();
    }
  }, 30000);
});
