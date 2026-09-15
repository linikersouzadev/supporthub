import type { DatabaseClient, Prisma } from '@supporthub/db';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import type {
  TicketChannelInput,
  TicketPriorityInput,
  TicketStatusInput,
  TicketTypeInput,
} from './ticket.schemas.js';

interface TicketListInput {
  page: number;
  pageSize: number;
  q?: string | undefined;
  organizationId?: string | undefined;
  projectId?: string | undefined;
  contactId?: string | undefined;
  type?: TicketTypeInput | undefined;
  priority?: TicketPriorityInput | undefined;
  channel?: TicketChannelInput | undefined;
  status?: TicketStatusInput | undefined;
  assignedToUserId?: string | undefined;
  unassigned?: boolean | undefined;
}

interface TicketCreateInput {
  organizationId: string;
  projectId?: string | null | undefined;
  contactId?: string | null | undefined;
  type: TicketTypeInput;
  channel: TicketChannelInput;
  subject: string;
  description: string;
  priority?: TicketPriorityInput | null | undefined;
  assignedToUserId?: string | null | undefined;
}

interface TicketUpdateInput {
  subject?: string | undefined;
  type?: TicketTypeInput | undefined;
  channel?: TicketChannelInput | undefined;
  priority?: TicketPriorityInput | null | undefined;
}

const ticketInclude = {
  organization: { select: { id: true, name: true, status: true } },
  project: { select: { id: true, name: true, code: true, status: true } },
  contact: { select: { id: true, name: true, email: true, phone: true, status: true } },
  assignedTo: { select: { id: true, name: true, email: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.TicketInclude;

function ticketSnapshot(ticket: {
  subject: string;
  type: TicketTypeInput;
  channel: TicketChannelInput;
  priority: TicketPriorityInput | null;
  status: TicketStatusInput;
  organizationId: string;
  projectId: string | null;
  contactId: string | null;
  assignedToUserId: string | null;
}) {
  return {
    subject: ticket.subject,
    type: ticket.type,
    channel: ticket.channel,
    priority: ticket.priority,
    status: ticket.status,
    organizationId: ticket.organizationId,
    projectId: ticket.projectId,
    contactId: ticket.contactId,
    assignedToUserId: ticket.assignedToUserId,
  };
}

function auditFields(
  workspaceId: string,
  actorUserId: string,
  action: string,
  entityId: string,
  metadata: RequestMetadata,
) {
  return {
    workspaceId,
    actorUserId,
    action,
    entityType: 'Ticket',
    entityId,
    ipAddress: metadata.ipAddress,
    userAgent: metadata.userAgent,
    requestId: metadata.requestId,
  };
}

async function requireTicketContext(
  db: DatabaseClient | Prisma.TransactionClient,
  workspaceId: string,
  input: Pick<TicketCreateInput, 'organizationId' | 'projectId' | 'contactId'>,
) {
  const organization = await db.organization.findFirst({
    where: { id: input.organizationId, workspaceId },
  });
  if (!organization) {
    throw new AppError('ORGANIZATION_NOT_FOUND', 404, 'Cliente não encontrado.');
  }
  if (organization.status !== 'ACTIVE') {
    throw new AppError('ORGANIZATION_INACTIVE', 409, 'O cliente está inativo.');
  }

  if (input.projectId) {
    const project = await db.project.findFirst({ where: { id: input.projectId, workspaceId } });
    if (!project) throw new AppError('PROJECT_NOT_FOUND', 404, 'Empreendimento não encontrado.');
    if (project.organizationId !== organization.id) {
      throw new AppError(
        'PROJECT_ORGANIZATION_MISMATCH',
        409,
        'O empreendimento não pertence ao cliente informado.',
      );
    }
    if (project.status !== 'ACTIVE') {
      throw new AppError('PROJECT_INACTIVE', 409, 'O empreendimento está inativo.');
    }
  }

  if (input.contactId) {
    const contact = await db.contact.findFirst({ where: { id: input.contactId, workspaceId } });
    if (!contact) throw new AppError('CONTACT_NOT_FOUND', 404, 'Contato não encontrado.');
    if (contact.status !== 'ACTIVE') {
      throw new AppError('CONTACT_INACTIVE', 409, 'O contato está inativo.');
    }
    if (contact.organizationId !== organization.id) {
      throw new AppError(
        'CONTACT_ORGANIZATION_MISMATCH',
        409,
        'O contato não pertence ao cliente informado.',
      );
    }
    if (input.projectId && contact.projectId && contact.projectId !== input.projectId) {
      throw new AppError(
        'CONTACT_PROJECT_MISMATCH',
        409,
        'O contato está associado a outro empreendimento.',
      );
    }
  }
}

async function requireAssignableMember(
  db: DatabaseClient | Prisma.TransactionClient,
  workspaceId: string,
  userId: string,
) {
  const membership = await db.workspaceMembership.findFirst({
    where: {
      workspaceId,
      userId,
      status: 'ACTIVE',
      role: { in: ['ADMIN', 'MANAGER', 'SUPPORT'] },
      user: { status: 'ACTIVE' },
    },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!membership) {
    throw new AppError(
      'TICKET_ASSIGNEE_NOT_FOUND',
      404,
      'Responsável disponível não encontrado.',
    );
  }
  return membership;
}

async function nextTicketNumber(tx: Prisma.TransactionClient, workspaceId: string) {
  const counter = await tx.workspaceTicketCounter.upsert({
    where: { workspaceId },
    create: { workspaceId, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
    select: { lastNumber: true },
  });
  return counter.lastNumber;
}

export async function listTickets(
  db: DatabaseClient,
  workspaceId: string,
  input: TicketListInput,
) {
  const exactNumber = input.q?.match(/^#?(\d+)$/)?.[1];
  const searchNumber = exactNumber ? Number(exactNumber) : undefined;
  const where: Prisma.TicketWhereInput = {
    workspaceId,
    ...(input.organizationId ? { organizationId: input.organizationId } : {}),
    ...(input.projectId ? { projectId: input.projectId } : {}),
    ...(input.contactId ? { contactId: input.contactId } : {}),
    ...(input.type ? { type: input.type } : {}),
    ...(input.priority ? { priority: input.priority } : {}),
    ...(input.channel ? { channel: input.channel } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.assignedToUserId ? { assignedToUserId: input.assignedToUserId } : {}),
    ...(input.unassigned === true ? { assignedToUserId: null } : {}),
    ...(input.q
      ? {
          OR: [
            ...(searchNumber !== undefined ? [{ number: searchNumber }] : []),
            { subject: { contains: input.q, mode: 'insensitive' as const } },
            { organization: { name: { contains: input.q, mode: 'insensitive' as const } } },
            { project: { is: { name: { contains: input.q, mode: 'insensitive' as const } } } },
            { contact: { is: { name: { contains: input.q, mode: 'insensitive' as const } } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.ticket.findMany({
      where,
      include: ticketInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.ticket.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    },
  };
}

export async function getTicket(db: DatabaseClient, workspaceId: string, ticketId: string) {
  const ticket = await db.ticket.findFirst({
    where: { id: ticketId, workspaceId },
    include: ticketInclude,
  });
  if (!ticket) throw new AppError('TICKET_NOT_FOUND', 404, 'Chamado não encontrado.');
  return ticket;
}

export async function listTicketAssignees(db: DatabaseClient, workspaceId: string) {
  const memberships = await db.workspaceMembership.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      role: { in: ['ADMIN', 'MANAGER', 'SUPPORT'] },
      user: { status: 'ACTIVE' },
    },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
  });
  return {
    items: memberships.map((membership) => ({
      userId: membership.userId,
      name: membership.user.name,
      email: membership.user.email,
      role: membership.role,
    })),
  };
}

export async function createTicket(
  db: DatabaseClient,
  workspaceId: string,
  actorUserId: string,
  input: TicketCreateInput,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    await requireTicketContext(tx, workspaceId, input);
    if (input.assignedToUserId) {
      await requireAssignableMember(tx, workspaceId, input.assignedToUserId);
    }
    const number = await nextTicketNumber(tx, workspaceId);
    const ticket = await tx.ticket.create({
      data: {
        workspaceId,
        number,
        organizationId: input.organizationId,
        projectId: input.projectId ?? null,
        contactId: input.contactId ?? null,
        createdByUserId: actorUserId,
        assignedToUserId: input.assignedToUserId ?? null,
        type: input.type,
        channel: input.channel,
        subject: input.subject,
        description: input.description,
        priority: input.priority ?? null,
        status: 'NEW',
      },
      include: ticketInclude,
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(workspaceId, actorUserId, 'TICKET_CREATED', ticket.id, metadata),
        after: ticketSnapshot(ticket),
        metadata: { number: ticket.number },
      },
    });
    return ticket;
  });
}

export async function updateTicket(
  db: DatabaseClient,
  workspaceId: string,
  ticketId: string,
  actorUserId: string,
  input: TicketUpdateInput,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.ticket.findFirst({ where: { id: ticketId, workspaceId } });
    if (!current) throw new AppError('TICKET_NOT_FOUND', 404, 'Chamado não encontrado.');

    const updated = await tx.ticket.update({
      where: { id: current.id },
      data: {
        ...(input.subject !== undefined ? { subject: input.subject } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.channel !== undefined ? { channel: input.channel } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
      },
      include: ticketInclude,
    });

    const classificationChanged =
      current.subject !== updated.subject ||
      current.type !== updated.type ||
      current.channel !== updated.channel;
    if (classificationChanged) {
      await tx.auditLog.create({
        data: {
          ...auditFields(workspaceId, actorUserId, 'TICKET_UPDATED', current.id, metadata),
          before: ticketSnapshot(current),
          after: ticketSnapshot(updated),
        },
      });
    }
    if (current.priority !== updated.priority) {
      await tx.auditLog.create({
        data: {
          ...auditFields(
            workspaceId,
            actorUserId,
            'TICKET_PRIORITY_CHANGED',
            current.id,
            metadata,
          ),
          before: { priority: current.priority },
          after: { priority: updated.priority },
        },
      });
    }
    return updated;
  });
}

export async function assignTicket(
  db: DatabaseClient,
  workspaceId: string,
  ticketId: string,
  actorUserId: string,
  assignedToUserId: string | null,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.ticket.findFirst({ where: { id: ticketId, workspaceId } });
    if (!current) throw new AppError('TICKET_NOT_FOUND', 404, 'Chamado não encontrado.');
    if (assignedToUserId) await requireAssignableMember(tx, workspaceId, assignedToUserId);
    if (current.assignedToUserId === assignedToUserId) {
      return tx.ticket.findUniqueOrThrow({ where: { id: current.id }, include: ticketInclude });
    }
    const updated = await tx.ticket.update({
      where: { id: current.id },
      data: { assignedToUserId },
      include: ticketInclude,
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(
          workspaceId,
          actorUserId,
          'TICKET_ASSIGNEE_CHANGED',
          current.id,
          metadata,
        ),
        before: { assignedToUserId: current.assignedToUserId },
        after: { assignedToUserId: updated.assignedToUserId },
      },
    });
    return updated;
  });
}
