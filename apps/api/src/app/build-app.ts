import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import Fastify, { LogController, type FastifyInstance } from 'fastify';
import type { AppConfig } from '../config/env.js';
import { registerHealthRoutes, type DatabaseReadiness } from '../modules/health/health.routes.js';
import { registerErrorHandlers } from '../shared/errors/error-handler.js';

export interface BuildAppOptions {
  config: AppConfig;
  database: DatabaseReadiness;
}

export async function buildApp({ config, database }: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    bodyLimit: config.BODY_LIMIT,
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
              ],
              censor: '[REDACTED]',
            },
          },
    requestIdHeader: 'x-request-id',
    logController: new LogController({
      requestIdLogLabel: 'requestId',
    }),
  });

  await app.register(helmet, {
    global: true,
  });

  await app.register(cors, {
    origin: config.WEB_ORIGIN,
    credentials: true,
  });

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-request-id', request.id);
    return payload;
  });

  registerErrorHandlers(app);
  await registerHealthRoutes(app, database);

  return app;
}
