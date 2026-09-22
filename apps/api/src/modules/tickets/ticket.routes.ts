import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance } from 'fastify';
import { requestMetadata } from '../../shared/security/request-metadata.js';
import type { AuthGuards } from '../auth/guards.js';
import {
  closeSchema,
  messageSchema,
  reopenSchema,
  resolveSchema,
  timelineQuerySchema,
  transitionSchema,
} from './conversation.schemas.js';
import { changeTicketState, createMessage, listTimeline } from './conversation.service.js';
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

  app.get('/tickets/:ticketId/timeline', { preHandler: readGuards }, async (request) => {
    const { ticketId } = ticketParamsSchema.parse(request.params);
    return listTimeline(
      db,
      request.auth!.workspaceId!,
      ticketId,
      request.auth!.userId,
      timelineQuerySchema.parse(request.query),
    );
  });

  const conversationGuards = [guards.requireTrustedOrigin, ...readGuards];
  app.post(
    '/tickets/:ticketId/messages',
    { preHandler: conversationGuards },
    async (request, reply) => {
      const { ticketId } = ticketParamsSchema.parse(request.params);
      const result = await createMessage(
        db,
        request.auth!.workspaceId!,
        ticketId,
        request.auth!.userId,
        messageSchema.parse(request.body),
        requestMetadata(request),
      );
      return reply.status(result.replayed ? 200 : 201).send(result);
    },
  );
  app.post(
    '/tickets/:ticketId/transitions',
    { preHandler: conversationGuards },
    async (request) => {
      const { ticketId } = ticketParamsSchema.parse(request.params);
      return changeTicketState(
        db,
        request.auth!.workspaceId!,
        ticketId,
        request.auth!.userId,
        { action: 'transition', ...transitionSchema.parse(request.body) },
        requestMetadata(request),
      );
    },
  );
  app.post('/tickets/:ticketId/resolve', { preHandler: conversationGuards }, async (request) => {
    const { ticketId } = ticketParamsSchema.parse(request.params);
    return changeTicketState(
      db,
      request.auth!.workspaceId!,
      ticketId,
      request.auth!.userId,
      { action: 'resolve', ...resolveSchema.parse(request.body) },
      requestMetadata(request),
    );
  });
  app.post('/tickets/:ticketId/close', { preHandler: conversationGuards }, async (request) => {
    const { ticketId } = ticketParamsSchema.parse(request.params);
    return changeTicketState(
      db,
      request.auth!.workspaceId!,
      ticketId,
      request.auth!.userId,
      { action: 'close', ...closeSchema.parse(request.body) },
      requestMetadata(request),
    );
  });
  app.post('/tickets/:ticketId/reopen', { preHandler: conversationGuards }, async (request) => {
    const { ticketId } = ticketParamsSchema.parse(request.params);
    return changeTicketState(
      db,
      request.auth!.workspaceId!,
      ticketId,
      request.auth!.userId,
      { action: 'reopen', ...reopenSchema.parse(request.body) },
      requestMetadata(request),
    );
  });
}
