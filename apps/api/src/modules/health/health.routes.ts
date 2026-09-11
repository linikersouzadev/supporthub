import type { FastifyInstance } from 'fastify';

export interface DatabaseReadiness {
  check(): Promise<void>;
}

export async function registerHealthRoutes(
  app: FastifyInstance,
  database: DatabaseReadiness,
): Promise<void> {
  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/ready', async (_request, reply) => {
    try {
      await database.check();
      return {
        status: 'ready',
        dependencies: {
          database: 'up',
        },
      };
    } catch (error) {
      app.log.warn({ err: error }, 'Readiness check failed');
      return reply.status(503).send({
        status: 'not_ready',
        dependencies: {
          database: 'down',
        },
      });
    }
  });
}
