import type { FastifyInstance } from 'fastify';

export interface DatabaseReadiness {
  check(): Promise<void>;
}

export async function registerHealthRoutes(
  app: FastifyInstance,
  database: DatabaseReadiness,
  storage: DatabaseReadiness | null = null,
): Promise<void> {
  app.get('/health', async () => ({ status: 'ok' }));

  app.get('/ready', async (_request, reply) => {
    if (storage) {
      const [db, objects] = await Promise.allSettled([database.check(), storage.check()]);
      const ok = db.status === 'fulfilled' && objects.status === 'fulfilled';
      return reply.status(ok ? 200 : 503).send({
        status: ok ? 'ready' : 'not_ready',
        dependencies: {
          database: db.status === 'fulfilled' ? 'up' : 'down',
          storage: objects.status === 'fulfilled' ? 'up' : 'down',
        },
      });
    }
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
