import cors from '@fastify/cors';
import { registerAttachmentRoutes } from '../modules/attachments/attachment.routes.js';
import type { ObjectStorage } from '../modules/attachments/object-storage.js';
import helmet from '@fastify/helmet';
import type { DatabaseClient } from '@supporthub/db';
import Fastify, { LogController, type FastifyInstance } from 'fastify';
import type { AppConfig } from '../config/env.js';
import { registerAuditRoutes } from '../modules/audit/audit.routes.js';
import { registerAuthRoutes } from '../modules/auth/auth.routes.js';
import { registerClientRoutes } from '../modules/clients/client.routes.js';
import { registerTicketRoutes } from '../modules/tickets/ticket.routes.js';
import { createAuthGuards } from '../modules/auth/guards.js';
import { registerHealthRoutes, type DatabaseReadiness } from '../modules/health/health.routes.js';
import { registerUserRoutes } from '../modules/users/user.routes.js';
import { registerWorkspaceRoutes } from '../modules/workspaces/workspace.routes.js';
import { registerErrorHandlers } from '../shared/errors/error-handler.js';

export interface BuildAppOptions {
  config: AppConfig;
  database: DatabaseReadiness;
  databaseClient?: DatabaseClient;
  objectStorage?: ObjectStorage | null;
}

export async function buildApp({
  config,
  database,
  databaseClient,
  objectStorage = null,
}: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: config.BODY_LIMIT,
    requestTimeout: 120_000,
    logger:
      config.NODE_ENV === 'test'
        ? false
        : {
            level: config.LOG_LEVEL,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'request.headers.authorization',
                'request.headers.cookie',
                'password',
                'passwordHash',
                '*.password',
                '*.passwordHash',
                '*.token',
                '*.tokenHash',
              ],
              censor: '[REDACTED]',
            },
          },
    requestIdHeader: 'x-request-id',
    logController: new LogController({
      requestIdLogLabel: 'requestId',
    }),
  });

  app.decorateRequest('auth', null);

  await app.register(helmet, { global: true });
  await app.register(cors, {
    origin: config.WEB_ORIGIN,
    credentials: true,
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-request-id', request.id);
    return payload;
  });

  registerErrorHandlers(app);
  await registerHealthRoutes(app, database, objectStorage);

  if (databaseClient) {
    const guards = createAuthGuards(databaseClient, config);
    await registerAuthRoutes(app, { db: databaseClient, config, guards });
    await registerWorkspaceRoutes(app, { db: databaseClient, guards });
    await registerUserRoutes(app, { db: databaseClient, config, guards });
    await registerAuditRoutes(app, { db: databaseClient, guards });
    await registerClientRoutes(app, { db: databaseClient, guards });
    await registerTicketRoutes(app, { db: databaseClient, guards });
    await registerAttachmentRoutes(app, {
      db: databaseClient,
      guards,
      config,
      storage: objectStorage,
    });
  }

  return app;
}
