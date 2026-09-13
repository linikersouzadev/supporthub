import {
  checkDatabaseConnection,
  createDatabaseClient,
  disconnectDatabase,
} from '@supporthub/db';
import { buildApp } from './app/build-app.js';
import { loadConfig } from './config/env.js';
import { loadRootEnvironment } from './config/load-root-env.js';

loadRootEnvironment();

const config = loadConfig();
const databaseClient = createDatabaseClient(config.DATABASE_URL);

const app = await buildApp({
  config,
  databaseClient,
  database: {
    check: () => checkDatabaseConnection(databaseClient),
  },
});

app.addHook('onClose', async () => {
  await disconnectDatabase(databaseClient);
});

try {
  await app.listen({ host: config.HOST, port: config.PORT });
} catch (error) {
  app.log.fatal({ err: error }, 'Failed to start API');
  await app.close();
  process.exitCode = 1;
}
