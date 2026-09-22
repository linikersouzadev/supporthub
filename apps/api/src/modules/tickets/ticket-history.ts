import { Prisma } from '@supporthub/db';
import { roleHasPermission, type Permission } from '@supporthub/domain';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import { liveEventPayloadSchema } from './ticket-event.schema.js';

/** All writers of an existing ticket acquire this lock before reading its state. */
export async function lockTicket(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  ticketId: string,
) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id" FROM "Ticket" WHERE "id" = ${ticketId} AND "workspaceId" = ${workspaceId} FOR UPDATE
  `);
  if (rows.length === 0) throw new AppError('TICKET_NOT_FOUND', 404, 'Chamado não encontrado.');
  return tx.ticket.findUniqueOrThrow({ where: { workspaceId_id: { workspaceId, id: ticketId } } });
}

export async function requireTicketPermission(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  actorUserId: string,
  permission: Permission,
) {
  const membership = await tx.workspaceMembership.findFirst({
    where: { workspaceId, userId: actorUserId, status: 'ACTIVE', user: { status: 'ACTIVE' } },
  });
  if (!membership || !roleHasPermission(membership.role, permission)) {
    throw new AppError('FORBIDDEN', 403, 'Você não possui permissão para esta ação.');
  }
  return membership.role;
}

export function assertEditable(status: string) {
  if (status === 'CLOSED')
    throw new AppError('TICKET_CLOSED', 409, 'Reabra o chamado antes de alterá-lo.');
  if (status === 'ESCALATED') {
    throw new AppError(
      'TICKET_STATE_CONFLICT',
      409,
      'Reabra ou recupere o chamado antes de alterá-lo.',
    );
  }
}

interface HistoryInput {
  workspaceId: string;
  ticketId: string;
  actorUserId: string;
  type: Prisma.TicketEventCreateInput['type'];
  metadata: RequestMetadata;
  before?: Prisma.InputJsonObject;
  after?: Prisma.InputJsonObject;
  details?: Prisma.InputJsonObject;
  messageId?: string;
  occurredAt?: Date;
}

/** Must run within the ticket mutation transaction; neither record can outlive a rollback. */
export async function recordTicketEvent(tx: Prisma.TransactionClient, input: HistoryInput) {
  const { workspaceId, ticketId, actorUserId, type, metadata, before, after, details = {} } = input;
  const payload = liveEventPayloadSchema.parse({
    schemaVersion: 1,
    origin: 'LIVE',
    ...details,
    ...(before ? { before } : {}),
    ...(after ? { after } : {}),
  });
  const ticket = await tx.ticket.update({
    where: { workspaceId_id: { workspaceId, id: ticketId } },
    data: { timelineSequence: { increment: 1 } },
    select: { timelineSequence: true },
  });
  const actor = await tx.user.findUniqueOrThrow({
    where: { id: actorUserId },
    select: { name: true },
  });
  const event = await tx.ticketEvent.create({
    data: {
      workspaceId,
      ticketId,
      actorUserId,
      actorName: actor.name,
      type,
      sequence: ticket.timelineSequence,
      occurredAt: input.occurredAt ?? new Date(),
      ...(input.messageId ? { messageId: input.messageId } : {}),
      payload,
    },
  });
  await tx.auditLog.create({
    data: {
      workspaceId,
      actorUserId,
      entityType: 'Ticket',
      entityId: ticketId,
      action: type,
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent,
      requestId: metadata.requestId,
      ...(before ? { before } : {}),
      ...(after ? { after } : {}),
      metadata: {
        eventId: event.id,
        ...details,
        ...(input.messageId ? { messageId: input.messageId } : {}),
      },
    },
  });
  return event;
}
