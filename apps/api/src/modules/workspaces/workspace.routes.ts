import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthGuards } from '../auth/guards.js';
import { requestMetadata } from '../../shared/security/request-metadata.js';

const updateWorkspaceSchema = z.object({ name: z.string().trim().min(2).max(120) });

export async function registerWorkspaceRoutes(
  app: FastifyInstance,
  { db, guards }: { db: DatabaseClient; guards: AuthGuards },
): Promise<void> {
  app.get('/workspaces', { preHandler: [guards.requireAuth] }, async (request) => {
    const memberships = await db.workspaceMembership.findMany({
      where: { userId: request.auth!.userId, status: 'ACTIVE' },
      include: { workspace: true },
      orderBy: { workspace: { name: 'asc' } },
    });
    return {
      items: memberships.map((membership) => ({
        id: membership.workspace.id,
        name: membership.workspace.name,
        slug: membership.workspace.slug,
        role: membership.role,
      })),
    };
  });

  app.get(
    '/workspace',
    {
      preHandler: [
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('workspace.read'),
      ],
    },
    async (request) => {
      const workspace = await db.workspace.findUniqueOrThrow({
        where: { id: request.auth!.workspaceId! },
        select: { id: true, name: true, slug: true, createdAt: true, updatedAt: true },
      });
      return workspace;
    },
  );

  app.patch(
    '/workspace',
    {
      preHandler: [
        guards.requireTrustedOrigin,
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('workspace.manage'),
      ],
    },
    async (request) => {
      const body = updateWorkspaceSchema.parse(request.body);
      const workspaceId = request.auth!.workspaceId!;
      const metadata = requestMetadata(request);
      return db.$transaction(async (tx) => {
        const before = await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } });
        const after = await tx.workspace.update({
          where: { id: workspaceId },
          data: { name: body.name },
          select: { id: true, name: true, slug: true, createdAt: true, updatedAt: true },
        });
        await tx.auditLog.create({
          data: {
            workspaceId,
            actorUserId: request.auth!.userId,
            action: 'WORKSPACE_UPDATED',
            entityType: 'Workspace',
            entityId: workspaceId,
            before: { name: before.name },
            after: { name: after.name },
            ipAddress: metadata.ipAddress,
            userAgent: metadata.userAgent,
            requestId: metadata.requestId,
          },
        });
        return after;
      });
    },
  );
}
