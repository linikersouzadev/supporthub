import type { DatabaseClient, Prisma } from '@supporthub/db';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import type { ClientStatus } from './clients.schemas.js';
import { requireActiveOrganization } from './organization.service.js';
import { requireActiveProject } from './project.service.js';

interface ListContactsInput {
  page: number;
  pageSize: number;
  q?: string | undefined;
  organizationId?: string | undefined;
  projectId?: string | undefined;
  status?: ClientStatus | undefined;
}

interface ContactMutationInput {
  projectId?: string | null | undefined;
  name?: string | undefined;
  email?: string | null | undefined;
  phone?: string | null | undefined;
  roleTitle?: string | null | undefined;
  notes?: string | null | undefined;
}

function contactSnapshot(contact: {
  organizationId: string;
  projectId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  roleTitle: string | null;
  notes: string | null;
  status: ClientStatus;
}) {
  return {
    organizationId: contact.organizationId,
    projectId: contact.projectId,
    name: contact.name,
    roleTitle: contact.roleTitle,
    hasEmail: Boolean(contact.email),
    hasPhone: Boolean(contact.phone),
    status: contact.status,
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
    entityType: 'Contact',
    entityId,
    ipAddress: metadata.ipAddress,
    userAgent: metadata.userAgent,
    requestId: metadata.requestId,
  };
}

export async function listContacts(
  db: DatabaseClient,
  workspaceId: string,
  input: ListContactsInput,
) {
  const where: Prisma.ContactWhereInput = {
    workspaceId,
    ...(input.organizationId ? { organizationId: input.organizationId } : {}),
    ...(input.projectId ? { projectId: input.projectId } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.q
      ? {
          OR: [
            { name: { contains: input.q, mode: 'insensitive' as const } },
            { email: { contains: input.q, mode: 'insensitive' as const } },
            { phone: { contains: input.q, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.contact.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: {
        organization: { select: { id: true, name: true, status: true } },
        project: { select: { id: true, name: true, status: true } },
      },
    }),
    db.contact.count({ where }),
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

export async function getContact(db: DatabaseClient, workspaceId: string, contactId: string) {
  const contact = await db.contact.findFirst({
    where: { id: contactId, workspaceId },
    include: {
      organization: { select: { id: true, name: true, status: true } },
      project: { select: { id: true, name: true, status: true } },
    },
  });
  if (!contact) throw new AppError('CONTACT_NOT_FOUND', 404, 'Contato não encontrado.');
  return contact;
}

async function validateContactRelations(
  db: DatabaseClient | Prisma.TransactionClient,
  workspaceId: string,
  organizationId: string,
  projectId: string | null | undefined,
) {
  await requireActiveOrganization(db, workspaceId, organizationId);
  if (projectId) {
    await requireActiveProject(db, workspaceId, projectId, organizationId);
  }
}

export async function createContact(
  db: DatabaseClient,
  workspaceId: string,
  actorUserId: string,
  input: {
    organizationId: string;
    projectId?: string | null | undefined;
    name: string;
    email?: string | null | undefined;
    phone?: string | null | undefined;
    roleTitle?: string | null | undefined;
    notes?: string | null | undefined;
  },
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    await validateContactRelations(tx, workspaceId, input.organizationId, input.projectId);
    const contact = await tx.contact.create({
      data: {
        workspaceId,
        organizationId: input.organizationId,
        projectId: input.projectId ?? null,
        name: input.name,
        email: input.email ?? null,
        phone: input.phone ?? null,
        roleTitle: input.roleTitle ?? null,
        notes: input.notes ?? null,
      },
      include: {
        organization: { select: { id: true, name: true, status: true } },
        project: { select: { id: true, name: true, status: true } },
      },
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(workspaceId, actorUserId, 'CONTACT_CREATED', contact.id, metadata),
        after: contactSnapshot(contact),
      },
    });
    return contact;
  });
}

export async function updateContact(
  db: DatabaseClient,
  workspaceId: string,
  contactId: string,
  actorUserId: string,
  input: ContactMutationInput,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.contact.findFirst({ where: { id: contactId, workspaceId } });
    if (!current) throw new AppError('CONTACT_NOT_FOUND', 404, 'Contato não encontrado.');

    if (input.projectId !== undefined) {
      await validateContactRelations(tx, workspaceId, current.organizationId, input.projectId);
    }

    const updated = await tx.contact.update({
      where: { id: current.id },
      data: {
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.roleTitle !== undefined ? { roleTitle: input.roleTitle } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      include: {
        organization: { select: { id: true, name: true, status: true } },
        project: { select: { id: true, name: true, status: true } },
      },
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(workspaceId, actorUserId, 'CONTACT_UPDATED', current.id, metadata),
        before: contactSnapshot(current),
        after: contactSnapshot(updated),
      },
    });
    return updated;
  });
}

async function setContactStatus(
  db: DatabaseClient,
  workspaceId: string,
  contactId: string,
  actorUserId: string,
  status: ClientStatus,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.contact.findFirst({ where: { id: contactId, workspaceId } });
    if (!current) throw new AppError('CONTACT_NOT_FOUND', 404, 'Contato não encontrado.');
    if (current.status === status) return current;
    if (status === 'ACTIVE') {
      await validateContactRelations(tx, workspaceId, current.organizationId, current.projectId);
    }
    const updated = await tx.contact.update({ where: { id: current.id }, data: { status } });
    await tx.auditLog.create({
      data: {
        ...auditFields(
          workspaceId,
          actorUserId,
          status === 'ACTIVE' ? 'CONTACT_ENABLED' : 'CONTACT_DISABLED',
          current.id,
          metadata,
        ),
        before: { status: current.status },
        after: { status: updated.status },
      },
    });
    return updated;
  });
}

export function disableContact(
  db: DatabaseClient,
  workspaceId: string,
  contactId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return setContactStatus(db, workspaceId, contactId, actorUserId, 'INACTIVE', metadata);
}

export function enableContact(
  db: DatabaseClient,
  workspaceId: string,
  contactId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return setContactStatus(db, workspaceId, contactId, actorUserId, 'ACTIVE', metadata);
}
