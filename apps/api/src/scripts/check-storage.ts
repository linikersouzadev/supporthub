import { loadRootEnvironment } from '../config/load-root-env.js';
import { S3Storage } from '../modules/attachments/s3-storage.js';
import { loadStorageConfig, loadTestStorageConfig } from '../modules/attachments/storage.config.js';

loadRootEnvironment();
const test = process.argv.includes('--test');
const config = test ? loadTestStorageConfig() : loadStorageConfig();
if (!config) throw new Error('Anexos desativados na configuração.');
await new S3Storage(config).check();
console.log(`Storage ${test ? 'de testes' : 'de desenvolvimento'} acessível e autenticado.`);
