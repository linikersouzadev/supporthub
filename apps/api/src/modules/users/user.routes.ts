import { ROLES, type Role } from '@supporthub/domain';
import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppConfig } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { requestMetadata } from '../../shared/security/request-metadata.js';
import type { AuthGuards } from '../auth/guards.js';
import { createInvitation } from '../auth/invitation.service.js';
import { changeMemberRole, disableMember, enableMember } from './membership.service.js';

const inviteSchema = z.object({
  email: z.string().email().max(320),
  role: z.enum(ROLES),
});
const roleSchema = z.object({ role: z.enum(ROLES) });
const userParamsSchema = z.object({ userId: z.string().uuid() });
const invitationParamsSchema = z.object({ invitationId: z.string().uuid() });

export async function registerUserRoutes(
  app: FastifyInstance,
  options: { db: DatabaseClient; config: AppConfig; guards: AuthGuards },
): Promise<void> {
  const { db, config, guards } = options;

  app.get(
    '/users',
    { preHandler: [guards.requireAuth, guards.requireWorkspace, guards.requirePermission('members.read')] },
    async (request) => {
      const workspaceId = request.auth!.workspaceId!;
      const memberships = await db.workspaceMembership.findMany({
        where: { workspaceId },
        include: { user: true },
        orderBy: [{ status: 'asc' }, { user: { name: 'asc' } }],
      });
      return {
        items: memberships.map((membership) => ({
          membershipId: membership.id,
          userId: membership.userId,
          name: membership.user.name,
          email: membership.user.email,
          role: membership.role,
          status: membership.status,
          userStatus: membership.user.status,
          createdAt: membership.createdAt,
        })),
      };
    },
  );

  app.get(
    '/users/invitations',
    { preHandler: [guards.requireAuth, guards.requireWorkspace, guards.requirePermission('members.invite')] },
    async (request) => {
      const items = await db.workspaceInvitation.findMany({
        where: {
          workspaceId: request.auth!.workspaceId!,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      });
      return { items };
    },
  );

  app.post(
    '/users/invitations',
    {
      preHandler: [
        guards.requireTrustedOrigin,
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('members.invite'),
      ],
    },
    async (request, reply) => {
      const body = inviteSchema.parse(request.body);
      const result = await createInvitation(
        db,
        config,
        request.auth!.workspaceId!,
        request.auth!.userId,
        body.email,
        body.role as Role,
        requestMetadata(request),
      );
      return reply.status(201).send(result);
    },
  );

  app.post(
    '/users/invitations/:invitationId/revoke',
    {
      preHandler: [
        guards.requireTrustedOrigin,
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('members.invite'),
      ],
    },
    async (request) => {
      const { invitationId } = invitationParamsSchema.parse(request.params);
      const workspaceId = request.auth!.workspaceId!;
      const invitation = await db.workspaceInvitation.findFirst({
        where: { id: invitationId, workspaceId },
      });
      if (!invitation) throw new AppError('NOT_FOUND', 404, 'Convite não encontrado.');
      if (invitation.acceptedAt) {
        throw new AppError('CONFLICT', 409, 'Convites aceitos não podem ser revogados.');
      }
      if (invitation.revokedAt) return { status: 'ok' };

      await db.$transaction(async (tx) => {
        await tx.workspaceInvitation.update({
          where: { id: invitation.id },
          data: { revokedAt: new Date() },
        });
        const metadata = requestMetadata(request);
        await tx.auditLog.create({
          data: {
            workspaceId,
            actorUserId: request.auth!.userId,
            action: 'INVITATION_REVOKED',
            entityType: 'WorkspaceInvitation',
            entityId: invitation.id,
            before: { revokedAt: null },
            after: { revokedAt: new Date().toISOString() },
            ipAddress: metadata.ipAddress,
            userAgent: metadata.userAgent,
            requestId: metadata.requestId,
          },
        });
      });
      return { status: 'ok' };
    },
  );

  app.patch(
    '/users/:userId/role',
    {
      preHandler: [
        guards.requireTrustedOrigin,
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('members.change_role'),
      ],
    },
    async (request) => {
      const { userId } = userParamsSchema.parse(request.params);
      const { role } = roleSchema.parse(request.body);
      const updated = await changeMemberRole(
        db,
        request.auth!.workspaceId!,
        userId,
        role as Role,
        request.auth!.userId,
        requestMetadata(request),
      );
      return { userId: updated.userId, role: updated.role, status: updated.status };
    },
  );

  app.post(
    '/users/:userId/disable',
    {
      preHandler: [
        guards.requireTrustedOrigin,
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('members.disable'),
      ],
    },
    async (request) => {
      const { userId } = userParamsSchema.parse(request.params);
      const updated = await disableMember(
        db,
        request.auth!.workspaceId!,
        userId,
        request.auth!.userId,
        requestMetadata(request),
      );
      return { userId: updated.userId, role: updated.role, status: updated.status };
    },
  );

  app.post(
    '/users/:userId/enable',
    {
      preHandler: [
        guards.requireTrustedOrigin,
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('members.disable'),
      ],
    },
    async (request) => {
      const { userId } = userParamsSchema.parse(request.params);
      const updated = await enableMember(
        db,
        request.auth!.workspaceId!,
        userId,
        request.auth!.userId,
        requestMetadata(request),
      );
      return { userId: updated.userId, role: updated.role, status: updated.status };
    },
  );
}
