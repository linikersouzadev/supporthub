import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance } from 'fastify';
import { requestMetadata } from '../../shared/security/request-metadata.js';
import type { AuthGuards } from '../auth/guards.js';
import {
  ticketAssignmentSchema,
  ticketCreateSchema,
  ticketListQuerySchema,
  ticketParamsSchema,
  ticketUpdateSchema,
} from './ticket.schemas.js';
import {
  assignTicket,
  createTicket,
  getTicket,
  listTicketAssignees,
  listTickets,
  updateTicket,
} from './ticket.service.js';

export async function registerTicketRoutes(
  app: FastifyInstance,
  options: { db: DatabaseClient; guards: AuthGuards },
): Promise<void> {
  const { db, guards } = options;
  const readGuards = [
    guards.requireAuth,
    guards.requireWorkspace,
    guards.requirePermission('tickets.read'),
  ];
  const createGuards = [
    guards.requireTrustedOrigin,
    guards.requireAuth,
    guards.requireWorkspace,
    guards.requirePermission('tickets.create'),
  ];
  const updateGuards = [
    guards.requireTrustedOrigin,
    guards.requireAuth,
    guards.requireWorkspace,
    guards.requirePermission('tickets.update'),
  ];
  const assignGuards = [
    guards.requireTrustedOrigin,
    guards.requireAuth,
    guards.requireWorkspace,
    guards.requirePermission('tickets.assign'),
  ];

  app.get('/tickets', { preHandler: readGuards }, async (request) => {
    const query = ticketListQuerySchema.parse(request.query);
    return listTickets(db, request.auth!.workspaceId!, query);
  });

  app.get('/tickets/assignees', { preHandler: readGuards }, async (request) => {
    return listTicketAssignees(db, request.auth!.workspaceId!);
  });

  app.post('/tickets', { preHandler: createGuards }, async (request, reply) => {
    const body = ticketCreateSchema.parse(request.body);
    const created = await createTicket(
      db,
      request.auth!.workspaceId!,
      request.auth!.userId,
      body,
      requestMetadata(request),
    );
    return reply.status(201).send(created);
  });

  app.get('/tickets/:ticketId', { preHandler: readGuards }, async (request) => {
    const { ticketId } = ticketParamsSchema.parse(request.params);
    return getTicket(db, request.auth!.workspaceId!, ticketId);
  });

  app.patch('/tickets/:ticketId', { preHandler: updateGuards }, async (request) => {
    const { ticketId } = ticketParamsSchema.parse(request.params);
    const body = ticketUpdateSchema.parse(request.body);
    return updateTicket(
      db,
      request.auth!.workspaceId!,
      ticketId,
      request.auth!.userId,
      body,
      requestMetadata(request),
    );
  });

  app.post('/tickets/:ticketId/assign', { preHandler: assignGuards }, async (request) => {
    const { ticketId } = ticketParamsSchema.parse(request.params);
    const body = ticketAssignmentSchema.parse(request.body);
    return assignTicket(
      db,
      request.auth!.workspaceId!,
      ticketId,
      request.auth!.userId,
      body.userId ?? null,
      requestMetadata(request),
    );
  });
}
