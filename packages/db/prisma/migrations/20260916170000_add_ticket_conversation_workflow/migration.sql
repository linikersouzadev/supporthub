-- Stop application writers during deployment. DDL and the legacy import commit together.
BEGIN;

CREATE TYPE "TicketMessageKind" AS ENUM ('PUBLIC_REPLY', 'INTERNAL_NOTE', 'CUSTOMER_MESSAGE');
CREATE TYPE "TicketResolutionCause" AS ENUM ('PROCEDURE', 'CONFIGURATION', 'PRODUCT_DEFECT', 'EXTERNAL_DEPENDENCY', 'TRAINING', 'UNDETERMINED');
CREATE TYPE "TicketEventType" AS ENUM ('TICKET_CREATED', 'TICKET_UPDATED', 'TICKET_PRIORITY_CHANGED', 'TICKET_ASSIGNEE_CHANGED', 'MESSAGE_CREATED', 'TICKET_STATUS_CHANGED', 'TICKET_RESOLVED', 'TICKET_CLOSED', 'TICKET_REOPENED', 'TICKET_HISTORY_INITIALIZED');

ALTER TABLE "Ticket"
  ADD COLUMN "closedAt" TIMESTAMPTZ(3),
  ADD COLUMN "firstResponseAt" TIMESTAMPTZ(3),
  ADD COLUMN "lastReopenedAt" TIMESTAMPTZ(3),
  ADD COLUMN "reopenCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "resolutionCause" "TicketResolutionCause",
  ADD COLUMN "resolutionSummary" TEXT,
  ADD COLUMN "resolvedAt" TIMESTAMPTZ(3),
  ADD COLUMN "timelineSequence" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "TicketMessage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "kind" "TicketMessageKind" NOT NULL,
  "content" TEXT NOT NULL,
  "recordedByUserId" TEXT NOT NULL,
  "recordedByName" TEXT NOT NULL,
  "contactId" TEXT,
  "contactName" TEXT,
  "clientMessageId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TicketMessage_content_length" CHECK (char_length(btrim("content")) BETWEEN 1 AND 8000),
  CONSTRAINT "TicketMessage_contact_kind" CHECK ("kind" = 'CUSTOMER_MESSAGE' OR ("contactId" IS NULL AND "contactName" IS NULL))
);

CREATE TABLE "TicketEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "type" "TicketEventType" NOT NULL,
  "actorUserId" TEXT,
  "actorName" TEXT,
  "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "payload" JSONB NOT NULL,
  "messageId" TEXT,
  "sourceAuditLogId" TEXT,
  CONSTRAINT "TicketEvent_positive_sequence" CHECK ("sequence" > 0),
  CONSTRAINT "TicketEvent_message_type" CHECK (("type" = 'MESSAGE_CREATED') = ("messageId" IS NOT NULL)),
  CONSTRAINT "TicketEvent_payload_version" CHECK (jsonb_typeof("payload") = 'object' AND "payload" @> '{"schemaVersion":1}'::jsonb)
);

CREATE UNIQUE INDEX "Contact_workspaceId_id_key" ON "Contact"("workspaceId", "id");
CREATE UNIQUE INDEX "Ticket_workspaceId_id_key" ON "Ticket"("workspaceId", "id");
CREATE INDEX "TicketMessage_workspaceId_ticketId_kind_createdAt_idx" ON "TicketMessage"("workspaceId", "ticketId", "kind", "createdAt");
CREATE UNIQUE INDEX "TicketMessage_workspaceId_ticketId_id_key" ON "TicketMessage"("workspaceId", "ticketId", "id");
CREATE UNIQUE INDEX "TicketMessage_workspaceId_ticketId_clientMessageId_key" ON "TicketMessage"("workspaceId", "ticketId", "clientMessageId");
CREATE UNIQUE INDEX "TicketEvent_sourceAuditLogId_key" ON "TicketEvent"("sourceAuditLogId");
CREATE INDEX "TicketEvent_workspaceId_ticketId_occurredAt_idx" ON "TicketEvent"("workspaceId", "ticketId", "occurredAt");
CREATE UNIQUE INDEX "TicketEvent_workspaceId_ticketId_sequence_key" ON "TicketEvent"("workspaceId", "ticketId", "sequence");
CREATE UNIQUE INDEX "TicketEvent_workspaceId_ticketId_messageId_key" ON "TicketEvent"("workspaceId", "ticketId", "messageId");

ALTER TABLE "TicketMessage" ADD CONSTRAINT "TicketMessage_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TicketMessage" ADD CONSTRAINT "TicketMessage_workspaceId_ticketId_fkey" FOREIGN KEY ("workspaceId", "ticketId") REFERENCES "Ticket"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TicketMessage" ADD CONSTRAINT "TicketMessage_recordedByUserId_fkey" FOREIGN KEY ("recordedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TicketMessage" ADD CONSTRAINT "TicketMessage_workspaceId_contactId_fkey" FOREIGN KEY ("workspaceId", "contactId") REFERENCES "Contact"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TicketEvent" ADD CONSTRAINT "TicketEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TicketEvent" ADD CONSTRAINT "TicketEvent_workspaceId_ticketId_fkey" FOREIGN KEY ("workspaceId", "ticketId") REFERENCES "Ticket"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TicketEvent" ADD CONSTRAINT "TicketEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TicketEvent" ADD CONSTRAINT "TicketEvent_workspaceId_ticketId_messageId_fkey" FOREIGN KEY ("workspaceId", "ticketId", "messageId") REFERENCES "TicketMessage"("workspaceId", "ticketId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Whitelist historical fields. Never copy arbitrary audit metadata (IP, secrets, etc.).
CREATE FUNCTION pg_temp.ticket_history_fields(doc JSONB) RETURNS JSONB LANGUAGE SQL IMMUTABLE AS $$
  SELECT COALESCE(jsonb_object_agg(key, value), '{}'::jsonb)
  FROM jsonb_each(CASE WHEN jsonb_typeof(doc) = 'object' THEN doc ELSE '{}'::jsonb END)
  WHERE key IN ('subject','type','channel','priority','status','organizationId','projectId','contactId','assignedToUserId');
$$;

CREATE FUNCTION pg_temp.ticket_history_valid(doc JSONB, action TEXT) RETURNS BOOLEAN LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE k TEXT; v JSONB;
BEGIN
  IF doc IS NULL OR jsonb_typeof(doc) <> 'object' THEN RETURN FALSE; END IF;
  IF action IN ('TICKET_CREATED', 'TICKET_UPDATED') THEN
    IF NOT (doc ?& ARRAY['subject','type','channel','priority','status','organizationId','projectId','contactId','assignedToUserId']) THEN RETURN FALSE; END IF;
    IF jsonb_typeof(doc->'subject') <> 'string' OR length(btrim(doc->>'subject')) NOT BETWEEN 3 AND 200 THEN RETURN FALSE; END IF;
    IF NOT COALESCE(doc->>'type' IN ('QUESTION','PROCEDURE','ERROR','INCIDENT','REQUEST','IMPROVEMENT','TRAINING','RETRAINING'),FALSE) THEN RETURN FALSE; END IF;
    IF NOT COALESCE(doc->>'channel' IN ('WHATSAPP_GROUP','WHATSAPP_DIRECT','PHONE','EMAIL','TRAINING','OTHER'),FALSE) THEN RETURN FALSE; END IF;
    IF NOT COALESCE(doc->>'status' IN ('NEW','TRIAGE','IN_PROGRESS','WAITING_CUSTOMER','ESCALATED','RESOLVED','CLOSED'),FALSE) THEN RETURN FALSE; END IF;
    IF jsonb_typeof(doc->'organizationId') <> 'string' THEN RETURN FALSE; END IF;
  END IF;
  IF action IN ('TICKET_CREATED','TICKET_UPDATED','TICKET_PRIORITY_CHANGED') THEN
    IF NOT (doc ? 'priority') OR NOT COALESCE(doc->'priority' = 'null'::jsonb OR doc->>'priority' IN ('CRITICAL','HIGH','MEDIUM','LOW'),FALSE) THEN RETURN FALSE; END IF;
  END IF;
  IF action = 'TICKET_ASSIGNEE_CHANGED' AND NOT (doc ? 'assignedToUserId') THEN RETURN FALSE; END IF;
  FOREACH k IN ARRAY ARRAY['organizationId','projectId','contactId','assignedToUserId'] LOOP
    IF doc ? k THEN
      v := doc->k;
      IF v <> 'null'::jsonb AND (jsonb_typeof(v) <> 'string' OR (doc->>k) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN RETURN FALSE; END IF;
    END IF;
  END LOOP;
  RETURN TRUE;
END;
$$;

-- A boundary snapshot records what is known now, including gaps in legacy evidence.
-- Legacy actor names are current labels at import, not assertions about historical names.
DO $$
DECLARE t RECORD; a RECORD; seq INTEGER; imported INTEGER; skipped INTEGER; has_creation BOOLEAN; actor_name TEXT;
BEGIN
  FOR t IN SELECT * FROM "Ticket" ORDER BY "id" FOR UPDATE LOOP
    seq := 0; imported := 0; skipped := 0; has_creation := FALSE;
    FOR a IN SELECT * FROM "AuditLog"
      WHERE "workspaceId" = t."workspaceId" AND "entityType" = 'Ticket' AND "entityId" = t."id"
      AND "action" IN ('TICKET_CREATED','TICKET_UPDATED','TICKET_PRIORITY_CHANGED','TICKET_ASSIGNEE_CHANGED')
      ORDER BY "createdAt", "id"
    LOOP
      IF pg_temp.ticket_history_valid(a."after", a."action")
        AND (a."action" = 'TICKET_CREATED' OR pg_temp.ticket_history_valid(a."before", a."action"))
        AND (a."action" <> 'TICKET_CREATED' OR NOT has_creation)
      THEN
        seq := seq + 1; imported := imported + 1;
        SELECT "name" INTO actor_name FROM "User" WHERE "id" = a."actorUserId";
        INSERT INTO "TicketEvent" ("id","workspaceId","ticketId","sequence","type","actorUserId","actorName","occurredAt","payload","sourceAuditLogId")
        VALUES (gen_random_uuid()::text,t."workspaceId",t."id",seq,a."action"::"TicketEventType",a."actorUserId",actor_name,a."createdAt" AT TIME ZONE 'UTC',
          jsonb_build_object('schemaVersion',1,'before',pg_temp.ticket_history_fields(a."before"),'after',pg_temp.ticket_history_fields(a."after"),'origin','LEGACY_AUDIT'),a."id");
        IF a."action" = 'TICKET_CREATED' THEN has_creation := TRUE; END IF;
      ELSE
        skipped := skipped + 1;
      END IF;
    END LOOP;
    seq := seq + 1;
    INSERT INTO "TicketEvent" ("id","workspaceId","ticketId","sequence","type","payload")
    VALUES (gen_random_uuid()::text,t."workspaceId",t."id",seq,'TICKET_HISTORY_INITIALIZED',
      jsonb_build_object('schemaVersion',1,'origin','LEGACY_BASELINE','importedEvents',imported,'skippedEvents',skipped,
        'creationRecovered',has_creation,'after',jsonb_build_object('subject',t."subject",'type',t."type",'channel',t."channel",'priority',t."priority",
        'status',t."status",'organizationId',t."organizationId",'projectId',t."projectId",'contactId',t."contactId",'assignedToUserId',t."assignedToUserId")));
    UPDATE "Ticket" SET "timelineSequence" = seq WHERE "id" = t."id";
  END LOOP;
END;
$$;

DROP FUNCTION pg_temp.ticket_history_valid(JSONB, TEXT);
DROP FUNCTION pg_temp.ticket_history_fields(JSONB);
COMMIT;
