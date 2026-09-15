-- Prompt 04: core ticket records with workspace-scoped human numbering.
CREATE TYPE "TicketType" AS ENUM ('QUESTION', 'PROCEDURE', 'ERROR', 'INCIDENT', 'REQUEST', 'IMPROVEMENT', 'TRAINING', 'RETRAINING');
CREATE TYPE "TicketPriority" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');
CREATE TYPE "TicketChannel" AS ENUM ('WHATSAPP_GROUP', 'WHATSAPP_DIRECT', 'PHONE', 'EMAIL', 'TRAINING', 'OTHER');
CREATE TYPE "TicketStatus" AS ENUM ('NEW', 'TRIAGE', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED');

CREATE TABLE "WorkspaceTicketCounter" (
  "workspaceId" TEXT NOT NULL,
  "lastNumber" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "WorkspaceTicketCounter_pkey" PRIMARY KEY ("workspaceId")
);

CREATE TABLE "Ticket" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "organizationId" TEXT NOT NULL,
  "projectId" TEXT,
  "contactId" TEXT,
  "createdByUserId" TEXT NOT NULL,
  "assignedToUserId" TEXT,
  "type" "TicketType" NOT NULL,
  "channel" "TicketChannel" NOT NULL,
  "subject" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "priority" "TicketPriority",
  "status" "TicketStatus" NOT NULL DEFAULT 'NEW',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Ticket_workspaceId_number_key" ON "Ticket"("workspaceId", "number");
CREATE INDEX "Ticket_workspaceId_status_createdAt_idx" ON "Ticket"("workspaceId", "status", "createdAt");
CREATE INDEX "Ticket_workspaceId_organizationId_createdAt_idx" ON "Ticket"("workspaceId", "organizationId", "createdAt");
CREATE INDEX "Ticket_workspaceId_projectId_createdAt_idx" ON "Ticket"("workspaceId", "projectId", "createdAt");
CREATE INDEX "Ticket_workspaceId_contactId_createdAt_idx" ON "Ticket"("workspaceId", "contactId", "createdAt");
CREATE INDEX "Ticket_workspaceId_assignedToUserId_status_idx" ON "Ticket"("workspaceId", "assignedToUserId", "status");
CREATE INDEX "Ticket_workspaceId_priority_createdAt_idx" ON "Ticket"("workspaceId", "priority", "createdAt");
CREATE INDEX "Ticket_workspaceId_type_createdAt_idx" ON "Ticket"("workspaceId", "type", "createdAt");

ALTER TABLE "WorkspaceTicketCounter" ADD CONSTRAINT "WorkspaceTicketCounter_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
