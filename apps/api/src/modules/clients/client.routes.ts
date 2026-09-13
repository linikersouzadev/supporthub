import type { DatabaseClient } from '@supporthub/db';
import type { FastifyInstance } from 'fastify';
import { requestMetadata } from '../../shared/security/request-metadata.js';
import type { AuthGuards } from '../auth/guards.js';
import {
  contactCreateSchema,
  contactListQuerySchema,
  contactParamsSchema,
  contactUpdateSchema,
  organizationCreateSchema,
  organizationListQuerySchema,
  organizationParamsSchema,
  organizationUpdateSchema,
  projectCreateSchema,
  projectListQuerySchema,
  projectParamsSchema,
  projectUpdateSchema,
} from './clients.schemas.js';
import {
  createContact,
  disableContact,
  enableContact,
  getContact,
  listContacts,
  updateContact,
} from './contact.service.js';
import {
  createOrganization,
  disableOrganization,
  enableOrganization,
  getOrganization,
  listOrganizations,
  updateOrganization,
} from './organization.service.js';
import {
  createProject,
  disableProject,
  enableProject,
  getProject,
  listProjects,
  updateProject,
} from './project.service.js';

export async function registerClientRoutes(
  app: FastifyInstance,
  { db, guards }: { db: DatabaseClient; guards: AuthGuards },
): Promise<void> {
  const readGuards = [
    guards.requireAuth,
    guards.requireWorkspace,
    guards.requirePermission('clients.read'),
  ];
  const writeGuards = [
    guards.requireTrustedOrigin,
    guards.requireAuth,
    guards.requireWorkspace,
    guards.requirePermission('clients.write'),
  ];
  const disableGuards = [
    guards.requireTrustedOrigin,
    guards.requireAuth,
    guards.requireWorkspace,
    guards.requirePermission('clients.disable'),
  ];

  app.get('/organizations', { preHandler: readGuards }, async (request) => {
    const query = organizationListQuerySchema.parse(request.query);
    return listOrganizations(db, request.auth!.workspaceId!, query);
  });

  app.post('/organizations', { preHandler: writeGuards }, async (request, reply) => {
    const body = organizationCreateSchema.parse(request.body);
    const created = await createOrganization(
      db,
      request.auth!.workspaceId!,
      request.auth!.userId,
      body,
      requestMetadata(request),
    );
    return reply.status(201).send(created);
  });

  app.get('/organizations/:organizationId', { preHandler: readGuards }, async (request) => {
    const { organizationId } = organizationParamsSchema.parse(request.params);
    return getOrganization(db, request.auth!.workspaceId!, organizationId);
  });

  app.patch('/organizations/:organizationId', { preHandler: writeGuards }, async (request) => {
    const { organizationId } = organizationParamsSchema.parse(request.params);
    const body = organizationUpdateSchema.parse(request.body);
    return updateOrganization(
      db,
      request.auth!.workspaceId!,
      organizationId,
      request.auth!.userId,
      body,
      requestMetadata(request),
    );
  });

  app.post('/organizations/:organizationId/disable', { preHandler: disableGuards }, async (request) => {
    const { organizationId } = organizationParamsSchema.parse(request.params);
    return disableOrganization(
      db,
      request.auth!.workspaceId!,
      organizationId,
      request.auth!.userId,
      requestMetadata(request),
    );
  });

  app.post('/organizations/:organizationId/enable', { preHandler: disableGuards }, async (request) => {
    const { organizationId } = organizationParamsSchema.parse(request.params);
    return enableOrganization(
      db,
      request.auth!.workspaceId!,
      organizationId,
      request.auth!.userId,
      requestMetadata(request),
    );
  });

  app.get(
    '/organizations/:organizationId/projects',
    { preHandler: readGuards },
    async (request) => {
      const { organizationId } = organizationParamsSchema.parse(request.params);
      const query = projectListQuerySchema.parse(request.query);
      return listProjects(db, request.auth!.workspaceId!, organizationId, query);
    },
  );

  app.post(
    '/organizations/:organizationId/projects',
    { preHandler: writeGuards },
    async (request, reply) => {
      const { organizationId } = organizationParamsSchema.parse(request.params);
      const body = projectCreateSchema.parse(request.body);
      const created = await createProject(
        db,
        request.auth!.workspaceId!,
        organizationId,
        request.auth!.userId,
        body,
        requestMetadata(request),
      );
      return reply.status(201).send(created);
    },
  );

  app.get('/projects/:projectId', { preHandler: readGuards }, async (request) => {
    const { projectId } = projectParamsSchema.parse(request.params);
    return getProject(db, request.auth!.workspaceId!, projectId);
  });

  app.patch('/projects/:projectId', { preHandler: writeGuards }, async (request) => {
    const { projectId } = projectParamsSchema.parse(request.params);
    const body = projectUpdateSchema.parse(request.body);
    return updateProject(
      db,
      request.auth!.workspaceId!,
      projectId,
      request.auth!.userId,
      body,
      requestMetadata(request),
    );
  });

  app.post('/projects/:projectId/disable', { preHandler: disableGuards }, async (request) => {
    const { projectId } = projectParamsSchema.parse(request.params);
    return disableProject(
      db,
      request.auth!.workspaceId!,
      projectId,
      request.auth!.userId,
      requestMetadata(request),
    );
  });

  app.post('/projects/:projectId/enable', { preHandler: disableGuards }, async (request) => {
    const { projectId } = projectParamsSchema.parse(request.params);
    return enableProject(
      db,
      request.auth!.workspaceId!,
      projectId,
      request.auth!.userId,
      requestMetadata(request),
    );
  });

  app.get('/contacts', { preHandler: readGuards }, async (request) => {
    const query = contactListQuerySchema.parse(request.query);
    return listContacts(db, request.auth!.workspaceId!, query);
  });

  app.post('/contacts', { preHandler: writeGuards }, async (request, reply) => {
    const body = contactCreateSchema.parse(request.body);
    const created = await createContact(
      db,
      request.auth!.workspaceId!,
      request.auth!.userId,
      body,
      requestMetadata(request),
    );
    return reply.status(201).send(created);
  });

  app.get('/contacts/:contactId', { preHandler: readGuards }, async (request) => {
    const { contactId } = contactParamsSchema.parse(request.params);
    return getContact(db, request.auth!.workspaceId!, contactId);
  });

  app.patch('/contacts/:contactId', { preHandler: writeGuards }, async (request) => {
    const { contactId } = contactParamsSchema.parse(request.params);
    const body = contactUpdateSchema.parse(request.body);
    return updateContact(
      db,
      request.auth!.workspaceId!,
      contactId,
      request.auth!.userId,
      body,
      requestMetadata(request),
    );
  });

  app.post('/contacts/:contactId/disable', { preHandler: disableGuards }, async (request) => {
    const { contactId } = contactParamsSchema.parse(request.params);
    return disableContact(
      db,
      request.auth!.workspaceId!,
      contactId,
      request.auth!.userId,
      requestMetadata(request),
    );
  });

  app.post('/contacts/:contactId/enable', { preHandler: disableGuards }, async (request) => {
    const { contactId } = contactParamsSchema.parse(request.params);
    return enableContact(
      db,
      request.auth!.workspaceId!,
      contactId,
      request.auth!.userId,
      requestMetadata(request),
    );
  });
}
