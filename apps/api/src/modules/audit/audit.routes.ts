import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AuthGuards } from '../auth/guards.js';

const auditQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(25),
  action: z.string().trim().min(1).max(100).optional(),
  actorUserId: z.string().uuid().optional(),
});

export async function registerAuditRoutes(
  app: FastifyInstance,
  { db, guards }: { db: DatabaseClient; guards: AuthGuards },
): Promise<void> {
  app.get(
    '/audit-logs',
    {
      preHandler: [
        guards.requireAuth,
        guards.requireWorkspace,
        guards.requirePermission('audit.read'),
      ],
    },
    async (request) => {
      const query = auditQuerySchema.parse(request.query);
      const workspaceId = request.auth!.workspaceId!;
      const where = {
        workspaceId,
        ...(query.action ? { action: query.action } : {}),
        ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      };
      const [items, total] = await Promise.all([
        db.auditLog.findMany({
          where,
          include: { actor: { select: { id: true, name: true, email: true } } },
          orderBy: { createdAt: 'desc' },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        db.auditLog.count({ where }),
      ]);
      return { items, page: query.page, pageSize: query.pageSize, total };
    },
  );
}
