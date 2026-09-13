import type { DatabaseClient, Prisma } from '@supporthub/db';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';

export interface AuditInput {
  workspaceId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  metadata?: Prisma.InputJsonValue;
}

export async function writeAudit(
  db: DatabaseClient,
  input: AuditInput,
  request: RequestMetadata,
): Promise<void> {
  const data: Prisma.AuditLogUncheckedCreateInput = {
    workspaceId: input.workspaceId ?? null,
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    ipAddress: request.ipAddress,
    userAgent: request.userAgent,
    requestId: request.requestId,
  };

  if (input.before !== undefined) data.before = input.before;
  if (input.after !== undefined) data.after = input.after;
  if (input.metadata !== undefined) data.metadata = input.metadata;

  await db.auditLog.create({ data });
}
