import { attachFiles, attachmentDto, attachmentSelect } from '../attachments/attachment.service.js';
import type { DatabaseClient, Prisma } from '@supporthub/db';
import {
  allowsMessage,
  MESSAGE_PERMISSIONS,
  requiresResolutionCause,
  transitionNeedsReason,
  transitionPermission,
} from '@supporthub/domain';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import type { MessageInput, StateCommand, TimelineQuery } from './conversation.schemas.js';
import { lockTicket, recordTicketEvent, requireTicketPermission } from './ticket-history.js';
import { requireAssignableMember, ticketInclude } from './ticket.service.js';

type StoredMessage = Prisma.TicketMessageGetPayload<{
  include: { attachments: { select: typeof attachmentSelect } };
}>;

function messageDto(message: StoredMessage) {
  return {
    id: message.id,
    kind: message.kind,
    content: message.content,
    createdAt: message.createdAt,
    attachments: message.attachments.map(attachmentDto),
    recordedBy: { id: message.recordedByUserId, name: message.recordedByName },
    contact: message.contactId ? { id: message.contactId, name: message.contactName } : null,
  };
}

export async function listTimeline(
  db: DatabaseClient,
  workspaceId: string,
  ticketId: string,
  actorUserId: string,
  query: TimelineQuery,
) {
  await requireTicketPermission(db, workspaceId, actorUserId, 'tickets.read');
  await requireTicketPermission(db, workspaceId, actorUserId, 'tickets.attachments.read');
  if (query.audience === 'INTERNAL')
    await requireTicketPermission(db, workspaceId, actorUserId, 'tickets.notes.read');
  const ticket = await db.ticket.findFirst({
    where: { id: ticketId, workspaceId },
    select: { id: true },
  });
  if (!ticket) throw new AppError('TICKET_NOT_FOUND', 404, 'Chamado não encontrado.');
  const eligible: Prisma.TicketEventWhereInput = {
    workspaceId,
    ticketId,
    ...(query.audience === 'PUBLIC'
      ? {
          type: 'MESSAGE_CREATED',
          message: { is: { kind: { in: ['PUBLIC_REPLY', 'CUSTOMER_MESSAGE'] } } },
        }
      : {}),
  };
  let beforeSequence: number | undefined;
  if (query.before) {
    const cursor = await db.ticketEvent.findFirst({
      where: { ...eligible, id: query.before },
      select: { sequence: true },
    });
    if (!cursor)
      throw new AppError('TIMELINE_CURSOR_INVALID', 400, 'Cursor inválido para esta conversa.');
    beforeSequence = cursor.sequence;
  }
  const rows = await db.ticketEvent.findMany({
    where: {
      ...eligible,
      ...(beforeSequence !== undefined ? { sequence: { lt: beforeSequence } } : {}),
    },
    orderBy: { sequence: 'desc' },
    take: query.limit + 1,
    include: {
      message: { include: { attachments: { select: attachmentSelect, orderBy: { id: 'asc' } } } },
    },
  });
  const hasMore = rows.length > query.limit;
  const page = rows.slice(0, query.limit).reverse();
  const items = page.map((event) => {
    // A distinct DTO: no internal sequence, payload, actor ID, or administrative metadata.
    if (query.audience === 'PUBLIC') {
      const message = event.message!;
      return {
        id: event.id,
        occurredAt: event.occurredAt,
        message: {
          id: message.id,
          kind: message.kind,
          content: message.content,
          createdAt: message.createdAt,
          attachments: message.attachments.map(attachmentDto),
          recordedByName: message.recordedByName,
          contactName: message.contactName,
        },
      };
    }
    return {
      id: event.id,
      type: event.type,
      sequence: event.sequence,
      occurredAt: event.occurredAt,
      recordedAt: event.recordedAt,
      actor: { id: event.actorUserId, name: event.actorName },
      payload: event.payload,
      message: event.message ? messageDto(event.message) : null,
    };
  });
  return { items, pagination: { hasMore, before: hasMore ? page[0]!.id : null } };
}

async function requireReadyForWork(
  tx: Prisma.TransactionClient,
  ticket: { workspaceId: string; priority: string | null; assignedToUserId: string | null },
) {
  if (!ticket.priority || !ticket.assignedToUserId) {
    throw new AppError(
      'TICKET_REQUIREMENTS_MISSING',
      409,
      'Defina prioridade e responsável antes de iniciar ou retomar o atendimento.',
    );
  }
  await requireAssignableMember(tx, ticket.workspaceId, ticket.assignedToUserId);
}

export async function createMessage(
  db: DatabaseClient,
  workspaceId: string,
  ticketId: string,
  actorUserId: string,
  input: MessageInput,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await lockTicket(tx, workspaceId, ticketId);
    await requireTicketPermission(tx, workspaceId, actorUserId, MESSAGE_PERMISSIONS[input.kind]);
    if (input.attachmentIds?.length)
      await requireTicketPermission(tx, workspaceId, actorUserId, 'tickets.attachments.create');
    const contactId = input.kind === 'CUSTOMER_MESSAGE' ? (input.contactId ?? null) : null;
    const existing = await tx.ticketMessage.findUnique({
      where: {
        workspaceId_ticketId_clientMessageId: {
          workspaceId,
          ticketId,
          clientMessageId: input.clientMessageId,
        },
      },
      include: {
        event: { select: { id: true } },
        attachments: { select: attachmentSelect, orderBy: { id: 'asc' } },
      },
    });
    if (existing) {
      if (
        existing.recordedByUserId !== actorUserId ||
        existing.kind !== input.kind ||
        existing.content !== input.content ||
        existing.contactId !== contactId ||
        JSON.stringify(existing.attachments.map((x) => x.id).sort()) !==
          JSON.stringify([...(input.attachmentIds ?? [])].sort())
      ) {
        throw new AppError(
          'MESSAGE_ID_CONFLICT',
          409,
          'Esta chave de envio já foi usada em outra operação.',
        );
      }
      return { message: messageDto(existing), eventId: existing.event!.id, replayed: true };
    }
    if (!allowsMessage(current.status, input.kind)) {
      throw new AppError(
        current.status === 'CLOSED' ? 'TICKET_CLOSED' : 'TICKET_STATE_CONFLICT',
        409,
        'O estado atual do chamado não permite este registro.',
      );
    }
    let contactName: string | null = null;
    if (contactId) {
      const contact = await tx.contact.findFirst({ where: { id: contactId, workspaceId } });
      if (!contact) throw new AppError('CONTACT_NOT_FOUND', 404, 'Contato não encontrado.');
      if (contact.status !== 'ACTIVE')
        throw new AppError('CONTACT_INACTIVE', 409, 'O contato está inativo.');
      if (contact.organizationId !== current.organizationId)
        throw new AppError(
          'CONTACT_ORGANIZATION_MISMATCH',
          409,
          'O contato não pertence ao cliente do chamado.',
        );
      if (current.projectId && contact.projectId && current.projectId !== contact.projectId)
        throw new AppError(
          'CONTACT_PROJECT_MISMATCH',
          409,
          'O contato pertence a outro empreendimento.',
        );
      contactName = contact.name;
    }
    const resumes = current.status === 'WAITING_CUSTOMER' && input.kind === 'CUSTOMER_MESSAGE';
    if (resumes) await requireReadyForWork(tx, current);
    const actor = await tx.user.findUniqueOrThrow({
      where: { id: actorUserId },
      select: { name: true },
    });
    const now = new Date();
    const message = await tx.ticketMessage.create({
      data: {
        workspaceId,
        ticketId,
        kind: input.kind,
        content: input.content,
        clientMessageId: input.clientMessageId,
        recordedByUserId: actorUserId,
        recordedByName: actor.name,
        contactId,
        contactName,
        createdAt: now,
      },
    });
    const attachments = await attachFiles(
      tx,
      workspaceId,
      ticketId,
      actorUserId,
      message.id,
      input.kind,
      input.attachmentIds ?? [],
      metadata,
    );
    await tx.ticket.update({
      where: { workspaceId_id: { workspaceId, id: ticketId } },
      data: {
        version: { increment: 1 },
        ...(input.kind === 'PUBLIC_REPLY' && !current.firstResponseAt
          ? { firstResponseAt: now }
          : {}),
        ...(resumes ? { status: 'IN_PROGRESS' } : {}),
      },
    });
    const event = await recordTicketEvent(tx, {
      workspaceId,
      ticketId,
      actorUserId,
      type: 'MESSAGE_CREATED',
      metadata,
      messageId: message.id,
      occurredAt: now,
      details: { kind: input.kind },
    });
    if (resumes) {
      await recordTicketEvent(tx, {
        workspaceId,
        ticketId,
        actorUserId,
        type: 'TICKET_STATUS_CHANGED',
        metadata,
        occurredAt: now,
        before: { status: current.status },
        after: { status: 'IN_PROGRESS' },
        details: { reason: 'Mensagem do cliente registrada.', causedByMessageId: message.id },
      });
    }
    return { message: messageDto({ ...message, attachments }), eventId: event.id, replayed: false };
  });
}

export async function changeTicketState(
  db: DatabaseClient,
  workspaceId: string,
  ticketId: string,
  actorUserId: string,
  command: StateCommand,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await lockTicket(tx, workspaceId, ticketId);
    const basicPermission =
      command.action === 'transition'
        ? 'tickets.transition'
        : command.action === 'resolve'
          ? 'tickets.resolve'
          : command.action === 'close'
            ? 'tickets.close'
            : 'tickets.reopen';
    await requireTicketPermission(tx, workspaceId, actorUserId, basicPermission);
    if (command.expectedVersion !== current.version)
      throw new AppError(
        'TICKET_VERSION_CONFLICT',
        409,
        'O chamado foi atualizado por outra operação. Recarregue e revise sua ação.',
      );
    const target =
      command.action === 'transition'
        ? command.toStatus
        : command.action === 'resolve'
          ? 'RESOLVED'
          : command.action === 'close'
            ? 'CLOSED'
            : 'TRIAGE';
    if (target === 'ESCALATED')
      throw new AppError(
        'TICKET_ESCALATION_UNAVAILABLE',
        409,
        'A escalada depende do módulo de problemas técnicos, previsto para o Bloco 7.',
      );
    const permission = transitionPermission(current.status, target, command.action);
    if (!permission)
      throw new AppError(
        current.status === 'CLOSED' ? 'TICKET_CLOSED' : 'TICKET_STATE_CONFLICT',
        409,
        'Esta ação não está disponível no estado atual.',
      );
    await requireTicketPermission(tx, workspaceId, actorUserId, permission);
    const reason = 'reason' in command ? command.reason : undefined;
    if (transitionNeedsReason(current.status, target, command.action) && !reason)
      throw new AppError('VALIDATION_ERROR', 400, 'Informe o motivo desta alteração.');
    if (target === 'IN_PROGRESS') await requireReadyForWork(tx, current);
    if (command.action === 'resolve' && requiresResolutionCause(current.type) && !command.cause)
      throw new AppError(
        'TICKET_RESOLUTION_INCOMPLETE',
        409,
        'Informe a causa da resolução de erro ou incidente.',
      );
    const now = new Date();
    const changes: Prisma.TicketUpdateInput = { status: target, version: { increment: 1 } };
    if (command.action === 'resolve')
      Object.assign(changes, {
        resolvedAt: now,
        resolutionSummary: command.summary,
        resolutionCause: command.cause ?? null,
      });
    if (command.action === 'close') changes.closedAt = now;
    if (command.action === 'reopen')
      Object.assign(changes, {
        resolvedAt: null,
        closedAt: null,
        resolutionSummary: null,
        resolutionCause: null,
        lastReopenedAt: now,
        reopenCount: { increment: 1 },
      });
    const updated = await tx.ticket.update({
      where: { workspaceId_id: { workspaceId, id: ticketId } },
      data: changes,
    });
    const lifecycle = (t: typeof current) => ({
      status: t.status,
      resolvedAt: t.resolvedAt?.toISOString() ?? null,
      closedAt: t.closedAt?.toISOString() ?? null,
      resolutionSummary: t.resolutionSummary,
      resolutionCause: t.resolutionCause,
      reopenCount: t.reopenCount,
      lastReopenedAt: t.lastReopenedAt?.toISOString() ?? null,
    });
    await recordTicketEvent(tx, {
      workspaceId,
      ticketId,
      actorUserId,
      metadata,
      occurredAt: now,
      type:
        command.action === 'resolve'
          ? 'TICKET_RESOLVED'
          : command.action === 'close'
            ? 'TICKET_CLOSED'
            : command.action === 'reopen'
              ? 'TICKET_REOPENED'
              : 'TICKET_STATUS_CHANGED',
      before: lifecycle(current),
      after: lifecycle(updated),
      ...(reason ? { details: { reason } } : {}),
    });
    return tx.ticket.findUniqueOrThrow({
      where: { workspaceId_id: { workspaceId, id: ticketId } },
      include: ticketInclude,
    });
  });
}
