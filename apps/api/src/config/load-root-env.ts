import { config as loadDotEnv } from 'dotenv';
import { fileURLToPath } from 'node:url';

export function loadRootEnvironment(): void {
  const rootEnvPath = fileURLToPath(new URL('../../../../.env', import.meta.url));
  loadDotEnv({ path: rootEnvPath });
}
