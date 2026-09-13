import type { DatabaseClient, Prisma } from '@supporthub/db';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';
import type { ClientStatus } from './clients.schemas.js';
import { requireActiveOrganization } from './organization.service.js';

interface ListProjectsInput {
  page: number;
  pageSize: number;
  q?: string | undefined;
  status?: ClientStatus | undefined;
}

function projectSnapshot(project: {
  organizationId: string;
  name: string;
  code: string | null;
  notes: string | null;
  status: ClientStatus;
}) {
  return {
    organizationId: project.organizationId,
    name: project.name,
    code: project.code,
    notes: project.notes,
    status: project.status,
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
    entityType: 'Project',
    entityId,
    ipAddress: metadata.ipAddress,
    userAgent: metadata.userAgent,
    requestId: metadata.requestId,
  };
}

export async function listProjects(
  db: DatabaseClient,
  workspaceId: string,
  organizationId: string,
  input: ListProjectsInput,
) {
  const organization = await db.organization.findFirst({
    where: { id: organizationId, workspaceId },
    select: { id: true },
  });
  if (!organization) throw new AppError('ORGANIZATION_NOT_FOUND', 404, 'Cliente não encontrado.');

  const where: Prisma.ProjectWhereInput = {
    workspaceId,
    organizationId,
    ...(input.status ? { status: input.status } : {}),
    ...(input.q
      ? {
          OR: [
            { name: { contains: input.q, mode: 'insensitive' as const } },
            { code: { contains: input.q, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.project.findMany({
      where,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: { _count: { select: { contacts: true } } },
    }),
    db.project.count({ where }),
  ]);
  return {
    items: items.map(({ _count, ...item }) => ({ ...item, contactCount: _count.contacts })),
    pagination: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    },
  };
}

export async function getProject(db: DatabaseClient, workspaceId: string, projectId: string) {
  const project = await db.project.findFirst({
    where: { id: projectId, workspaceId },
    include: {
      organization: { select: { id: true, name: true, status: true } },
      _count: { select: { contacts: true } },
    },
  });
  if (!project) throw new AppError('PROJECT_NOT_FOUND', 404, 'Empreendimento não encontrado.');
  const { _count, ...item } = project;
  return { ...item, contactCount: _count.contacts };
}

export async function requireActiveProject(
  db: DatabaseClient | Prisma.TransactionClient,
  workspaceId: string,
  projectId: string,
  organizationId: string,
) {
  const project = await db.project.findFirst({ where: { id: projectId, workspaceId } });
  if (!project) throw new AppError('PROJECT_NOT_FOUND', 404, 'Empreendimento não encontrado.');
  if (project.organizationId !== organizationId) {
    throw new AppError(
      'PROJECT_ORGANIZATION_MISMATCH',
      409,
      'O empreendimento não pertence ao cliente informado.',
    );
  }
  if (project.status !== 'ACTIVE') {
    throw new AppError('PROJECT_INACTIVE', 409, 'O empreendimento está inativo.');
  }
  return project;
}

export async function createProject(
  db: DatabaseClient,
  workspaceId: string,
  organizationId: string,
  actorUserId: string,
  input: { name: string; code?: string | null | undefined; notes?: string | null | undefined },
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    await requireActiveOrganization(tx, workspaceId, organizationId);
    const project = await tx.project.create({
      data: {
        workspaceId,
        organizationId,
        name: input.name,
        code: input.code ?? null,
        notes: input.notes ?? null,
      },
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(workspaceId, actorUserId, 'PROJECT_CREATED', project.id, metadata),
        after: projectSnapshot(project),
      },
    });
    return { ...project, contactCount: 0 };
  });
}

export async function updateProject(
  db: DatabaseClient,
  workspaceId: string,
  projectId: string,
  actorUserId: string,
  input: { name?: string | undefined; code?: string | null | undefined; notes?: string | null | undefined },
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.project.findFirst({ where: { id: projectId, workspaceId } });
    if (!current) throw new AppError('PROJECT_NOT_FOUND', 404, 'Empreendimento não encontrado.');
    const updated = await tx.project.update({
      where: { id: current.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
    });
    await tx.auditLog.create({
      data: {
        ...auditFields(workspaceId, actorUserId, 'PROJECT_UPDATED', current.id, metadata),
        before: projectSnapshot(current),
        after: projectSnapshot(updated),
      },
    });
    return updated;
  });
}

async function setProjectStatus(
  db: DatabaseClient,
  workspaceId: string,
  projectId: string,
  actorUserId: string,
  status: ClientStatus,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const current = await tx.project.findFirst({ where: { id: projectId, workspaceId } });
    if (!current) throw new AppError('PROJECT_NOT_FOUND', 404, 'Empreendimento não encontrado.');
    if (current.status === status) return current;
    if (status === 'ACTIVE') {
      await requireActiveOrganization(tx, workspaceId, current.organizationId);
    }
    const updated = await tx.project.update({ where: { id: current.id }, data: { status } });
    await tx.auditLog.create({
      data: {
        ...auditFields(
          workspaceId,
          actorUserId,
          status === 'ACTIVE' ? 'PROJECT_ENABLED' : 'PROJECT_DISABLED',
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

export function disableProject(
  db: DatabaseClient,
  workspaceId: string,
  projectId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return setProjectStatus(db, workspaceId, projectId, actorUserId, 'INACTIVE', metadata);
}

export function enableProject(
  db: DatabaseClient,
  workspaceId: string,
  projectId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return setProjectStatus(db, workspaceId, projectId, actorUserId, 'ACTIVE', metadata);
}
