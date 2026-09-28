import { assertTestDatabaseUrl, createDatabaseClient, disconnectDatabase } from '@supporthub/db';
import { loadRootEnvironment } from '../config/load-root-env.js';
import { cleanupAttachments } from '../modules/attachments/attachment.service.js';
import { S3Storage } from '../modules/attachments/s3-storage.js';
import { loadStorageConfig, loadTestStorageConfig } from '../modules/attachments/storage.config.js';

loadRootEnvironment();
const flags = process.argv.slice(2);
if (flags.some((x) => !['--execute', '--test'].includes(x)))
  throw new Error('Use somente --test e/ou --execute.');
const test = flags.includes('--test');
const url = test ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
if (!url) throw new Error('Configure o banco de dados do ambiente selecionado.');
if (test) assertTestDatabaseUrl(url);
const config = test ? loadTestStorageConfig() : loadStorageConfig();
if (!config) throw new Error('Configure o storage antes da limpeza.');
const db = createDatabaseClient(url);
try {
  const report = await cleanupAttachments(db, new S3Storage(config), flags.includes('--execute'));
  console.log(JSON.stringify(report));
  if (report.failures) process.exitCode = 1;
} finally {
  await disconnectDatabase(db);
}
