import type { Role } from '@supporthub/domain';
import type { DatabaseClient, Prisma } from '@supporthub/db';
import { AppError } from '../../shared/errors/app-error.js';
import type { RequestMetadata } from '../../shared/security/request-metadata.js';

async function lockWorkspaceAdministration(
  tx: Prisma.TransactionClient,
  workspaceId: string,
): Promise<void> {
  await tx.$queryRaw<Array<{ locked: number }>>`
    WITH workspace_lock AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended(${workspaceId}, 0))
    )
    SELECT 1::int AS locked
    FROM workspace_lock
  `;
}

async function ensureAdminCanBeRemoved(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  membershipId: string,
) {
  const count = await tx.workspaceMembership.count({
    where: { workspaceId, status: 'ACTIVE', role: 'ADMIN' },
  });
  if (count <= 1) {
    throw new AppError(
      'LAST_ADMIN_REQUIRED',
      409,
      'O Workspace precisa manter pelo menos um Administrador ativo.',
    );
  }
  const membership = await tx.workspaceMembership.findUnique({ where: { id: membershipId } });
  if (!membership || membership.workspaceId !== workspaceId) {
    throw new AppError('MEMBER_NOT_FOUND', 404, 'Membro não encontrado.');
  }
}

export async function changeMemberRole(
  db: DatabaseClient,
  workspaceId: string,
  targetUserId: string,
  role: Role,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    await lockWorkspaceAdministration(tx, workspaceId);
    const membership = await tx.workspaceMembership.findUnique({
      where: { userId_workspaceId: { userId: targetUserId, workspaceId } },
      include: { user: true },
    });
    if (!membership) throw new AppError('MEMBER_NOT_FOUND', 404, 'Membro não encontrado.');
    if (membership.role === role) return membership;

    if (membership.status === 'ACTIVE' && membership.role === 'ADMIN' && role !== 'ADMIN') {
      await ensureAdminCanBeRemoved(tx, workspaceId, membership.id);
    }

    const updated = await tx.workspaceMembership.update({
      where: { id: membership.id },
      data: { role },
      include: { user: true },
    });
    await tx.auditLog.create({
      data: {
        workspaceId,
        actorUserId,
        action: 'MEMBER_ROLE_CHANGED',
        entityType: 'WorkspaceMembership',
        entityId: membership.id,
        before: { role: membership.role },
        after: { role },
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        requestId: metadata.requestId,
      },
    });
    return updated;
  });
}

export async function disableMember(
  db: DatabaseClient,
  workspaceId: string,
  targetUserId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    await lockWorkspaceAdministration(tx, workspaceId);
    const membership = await tx.workspaceMembership.findUnique({
      where: { userId_workspaceId: { userId: targetUserId, workspaceId } },
      include: { user: true },
    });
    if (!membership) throw new AppError('MEMBER_NOT_FOUND', 404, 'Membro não encontrado.');
    if (membership.status === 'DISABLED') return membership;
    if (membership.status === 'ACTIVE' && membership.role === 'ADMIN') {
      await ensureAdminCanBeRemoved(tx, workspaceId, membership.id);
    }

    const updated = await tx.workspaceMembership.update({
      where: { id: membership.id },
      data: { status: 'DISABLED' },
      include: { user: true },
    });
    await tx.session.updateMany({
      where: { userId: targetUserId, activeWorkspaceId: workspaceId, revokedAt: null },
      data: { activeWorkspaceId: null },
    });
    await tx.auditLog.create({
      data: {
        workspaceId,
        actorUserId,
        action: 'MEMBER_DISABLED',
        entityType: 'WorkspaceMembership',
        entityId: membership.id,
        before: { status: membership.status },
        after: { status: 'DISABLED' },
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        requestId: metadata.requestId,
      },
    });
    return updated;
  });
}

export async function enableMember(
  db: DatabaseClient,
  workspaceId: string,
  targetUserId: string,
  actorUserId: string,
  metadata: RequestMetadata,
) {
  return db.$transaction(async (tx) => {
    const membership = await tx.workspaceMembership.findUnique({
      where: { userId_workspaceId: { userId: targetUserId, workspaceId } },
      include: { user: true },
    });
    if (!membership) throw new AppError('MEMBER_NOT_FOUND', 404, 'Membro não encontrado.');
    if (membership.status === 'ACTIVE') return membership;

    const updated = await tx.workspaceMembership.update({
      where: { id: membership.id },
      data: { status: 'ACTIVE' },
      include: { user: true },
    });
    await tx.auditLog.create({
      data: {
        workspaceId,
        actorUserId,
        action: 'MEMBER_ENABLED',
        entityType: 'WorkspaceMembership',
        entityId: membership.id,
        before: { status: membership.status },
        after: { status: 'ACTIVE' },
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        requestId: metadata.requestId,
      },
    });
    return updated;
  });
}
