BEGIN;

CREATE TYPE "AttachmentState" AS ENUM ('UPLOADING', 'READY', 'ATTACHED', 'FAILED', 'CANCELED', 'EXPIRED');

CREATE TABLE "Attachment" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "messageId" TEXT,
  "uploadedByUserId" TEXT NOT NULL,
  "clientUploadId" TEXT NOT NULL,
  "kind" "TicketMessageKind" NOT NULL,
  "state" "AttachmentState" NOT NULL DEFAULT 'UPLOADING',
  "name" TEXT,
  "declaredMime" TEXT,
  "mimeType" TEXT,
  "size" INTEGER,
  "sha256" TEXT,
  "objectKey" TEXT NOT NULL,
  "bucket" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(3),
  "attachedAt" TIMESTAMPTZ(3),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "cleanupAfter" TIMESTAMPTZ(3),
  "objectDeletedAt" TIMESTAMPTZ(3),
  CONSTRAINT "Attachment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Attachment_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Attachment_workspaceId_ticketId_fkey" FOREIGN KEY ("workspaceId", "ticketId") REFERENCES "Ticket"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Attachment_workspaceId_ticketId_messageId_fkey" FOREIGN KEY ("workspaceId", "ticketId", "messageId") REFERENCES "TicketMessage"("workspaceId", "ticketId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Attachment_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Attachment_association_check" CHECK (
    ("state" = 'ATTACHED' AND "messageId" IS NOT NULL AND "attachedAt" IS NOT NULL AND "cleanupAfter" IS NULL AND "objectDeletedAt" IS NULL)
    OR ("state" <> 'ATTACHED' AND "messageId" IS NULL AND "attachedAt" IS NULL)
  ),
  CONSTRAINT "Attachment_ready_metadata_check" CHECK (
    "state" NOT IN ('READY', 'ATTACHED') OR
    ("name" IS NOT NULL AND "mimeType" IS NOT NULL AND "size" IS NOT NULL AND "size" BETWEEN 1 AND 10485760
      AND "sha256" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$' AND "completedAt" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "Attachment_objectKey_key" ON "Attachment"("objectKey");
CREATE UNIQUE INDEX "Attachment_workspaceId_ticketId_id_key" ON "Attachment"("workspaceId", "ticketId", "id");
CREATE UNIQUE INDEX "Attachment_workspaceId_ticketId_clientUploadId_key" ON "Attachment"("workspaceId", "ticketId", "clientUploadId");
CREATE INDEX "Attachment_workspaceId_ticketId_state_attachedAt_id_idx" ON "Attachment"("workspaceId", "ticketId", "state", "attachedAt", "id");
CREATE INDEX "Attachment_workspaceId_ticketId_uploadedByUserId_state_idx" ON "Attachment"("workspaceId", "ticketId", "uploadedByUserId", "state");
CREATE INDEX "Attachment_state_expiresAt_idx" ON "Attachment"("state", "expiresAt");
CREATE INDEX "Attachment_bucket_cleanupAfter_objectDeletedAt_idx" ON "Attachment"("bucket", "cleanupAfter", "objectDeletedAt");

COMMIT;
