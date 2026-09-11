import { describe, expect, it } from 'vitest';
import { checkDatabaseConnection, createDatabaseClient, disconnectDatabase } from './prisma-client.js';

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)('PostgreSQL integration', () => {
  it('connects to the configured PostgreSQL instance', async () => {
    const client = createDatabaseClient(databaseUrl!);

    await expect(checkDatabaseConnection(client)).resolves.toBeUndefined();
    await disconnectDatabase(client);
  });
});
