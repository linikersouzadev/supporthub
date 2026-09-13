import type { DatabaseClient, Prisma } from '@supporthub/db';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import type { ClientStatus } from './clients.schemas.js';

interface ListOrganizationsInput {
  page: number;
  pageSize: number;
  q?: string | undefined;
  status?: ClientStatus | undefined;
}

function organizationSnapshot(organization: {
  name: string;
  notes: string | null;
  status: ClientStatus;
}) {
  return {
    name: organization.name,
    notes: organization.notes,
    status: organization.status,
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
    entityType: 'Organization',
    entityId,
    ipAddress: metadata.ipAddress,
    userAgent: metadata.userAgent,
    requestId: metadata.requestId,
  };
}

export async function listOrganizations(
  db: DatabaseClient,
  workspaceId: string,
  input: ListOrganizationsInput,
) {
  const where: Prisma.OrganizationWhereInput = {
    workspaceId,
    ...(input.status ? { status: input.status } : {}),
    ...(input.q
      ? { name: { contains: input.q, mode: 'insensitive' as const } }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.organization.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: { _count: { select: { projects: true, contacts: true } } },
    }),
    db.organization.count({ where }),
  ]);

  return {
    items: items.map(({ _count, ...item }) => ({
      ...item,
      projectCount: _count.projects,
      contactCount: _count.contacts,
    })),
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    },
  };
}

export async function getOrganization(
  db: DatabaseClient,
  workspaceId: string,
  organizationId: string,
) {
  const organization = await db.organization.findFirst({
    where: { id: organizationId, workspaceId },
    include: { _count: { select: { projects: true, contacts: true } } },
  });
  if (!organization) {
    throw new AppError('ORGANIZATION_NOT_FOUND', 404, 'Cliente não encontrado.');
  }
  const { _count, ...item } = organization;
  return { ...item, projectCount: _count.projects, contactCount: _count.contacts };
}

export async function requireActiveOrganization(
  db: DatabaseClient | Prisma.TransactionClient,
  workspaceId: string,
  organizationId: string,
) {
  const organization = await db.organization.findFirst({
    where: { id: organizationId, workspaceId },
  });
  if (!organization) {
    throw new AppError('ORGANIZATION_NOT_FOUND', 404, 'Cliente não encontrado.');
  }
  if (organization.status !== 'ACTIVE') {
    throw new AppError('ORGANIZATION_INACTIVE', 409, 'O cliente está inativo.');
  }
  return organization;
}

export async function createOrganization(
  db: DatabaseClient,
  workspaceId: string,
  actorUserId: string,
  input: { name: string; notes?: string | null | undefined },
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        workspaceId,
        name: input.name,
        notes: input.notes ?? null,
      },
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(workspaceId, actorUserId, 'ORGANIZATION_CREATED', organization.id, metadata),
        after: organizationSnapshot(organization),
      },
    });
    return { ...organization, projectCount: 0, contactCount: 0 };
  });
}

export async function updateOrganization(
  db: DatabaseClient,
  workspaceId: string,
  organizationId: string,
  actorUserId: string,
  input: { name?: string | undefined; notes?: string | null | undefined },
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.organization.findFirst({ where: { id: organizationId, workspaceId } });
    if (!current) throw new AppError('ORGANIZATION_NOT_FOUND', 404, 'Cliente não encontrado.');
    const updated = await tx.organization.update({
      where: { id: current.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(workspaceId, actorUserId, 'ORGANIZATION_UPDATED', current.id, metadata),
        before: organizationSnapshot(current),
        after: organizationSnapshot(updated),
      },
    });
    return updated;
  });
}

async function setOrganizationStatus(
  db: DatabaseClient,
  workspaceId: string,
  organizationId: string,
  actorUserId: string,
  status: ClientStatus,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.organization.findFirst({ where: { id: organizationId, workspaceId } });
    if (!current) throw new AppError('ORGANIZATION_NOT_FOUND', 404, 'Cliente não encontrado.');
    if (current.status === status) return current;
    const updated = await tx.organization.update({ where: { id: current.id }, data: { status } });
    await tx.auditLog.create({
      data: {
        ...auditFields(
          workspaceId,
          actorUserId,
          status === 'ACTIVE' ? 'ORGANIZATION_ENABLED' : 'ORGANIZATION_DISABLED',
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

export function disableOrganization(
  db: DatabaseClient,
  workspaceId: string,
  organizationId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return setOrganizationStatus(db, workspaceId, organizationId, actorUserId, 'INACTIVE', metadata);
}

export function enableOrganization(
  db: DatabaseClient,
  workspaceId: string,
  organizationId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return setOrganizationStatus(db, workspaceId, organizationId, actorUserId, 'ACTIVE', metadata);
}
