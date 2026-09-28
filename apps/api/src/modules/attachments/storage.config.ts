import { z } from 'zod';
import { AppError } from '../../shared/errors/app-error.js';

const endpoint = z
  .string()
  .url()
  .refine((s) => {
    const u = new URL(s);
    return (
      ['http:', 'https:'].includes(u.protocol) &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      u.pathname === '/'
    );
  }, 'Use a root HTTP(S) endpoint without credentials, path or query.');
const schema = z.object({
  S3_ENDPOINT: endpoint,
  S3_PUBLIC_ENDPOINT: endpoint.optional(),
  S3_REGION: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .default('garage'),
  S3_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),
  S3_ACCESS_KEY_ID: z.string().min(3).max(128),
  S3_SECRET_ACCESS_KEY: z.string().min(16).max(256),
  S3_SESSION_TOKEN: z.string().min(1).optional(),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('true'),
});
export type StorageConfig = z.infer<typeof schema>;

export function loadStorageConfig(env: NodeJS.ProcessEnv = process.env): StorageConfig | null {
  const enabled = env.ATTACHMENTS_ENABLED ?? 'true';
  if (!['true', 'false'].includes(enabled)) throw new Error('Invalid ATTACHMENTS_ENABLED.');
  if (enabled === 'false') return null;
  const parsed = schema.safeParse({ ...env, S3_SESSION_TOKEN: env.S3_SESSION_TOKEN || undefined });
  if (!parsed.success) {
    // Report field names only: Zod messages must not echo credentials.
    throw new Error(
      `Configure attachment storage: ${parsed.error.issues.map((x) => x.path.join('.')).join(', ')}.`,
    );
  }
  const config = parsed.data;
  for (const value of [config.S3_ENDPOINT, config.S3_PUBLIC_ENDPOINT ?? config.S3_ENDPOINT]) {
    const u = new URL(value);
    if (
      u.protocol !== 'https:' &&
      !['localhost', '127.0.0.1', '[::1]', 'storage', 'storage-test'].includes(u.hostname)
    )
      throw new Error('Remote storage endpoints require HTTPS.');
    if (env.NODE_ENV === 'production' && u.protocol !== 'https:')
      throw new Error('Production storage requires HTTPS.');
  }
  return config;
}

export function loadTestStorageConfig(env: NodeJS.ProcessEnv = process.env): StorageConfig {
  for (const name of ['ENDPOINT', 'BUCKET', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY']) {
    if (!env[`TEST_S3_${name}`])
      throw new Error(`TEST_S3_${name} is required; no development fallback.`);
  }
  if (!/^supporthub-test(?:-[a-z0-9-]+)?$/.test(env.TEST_S3_BUCKET!))
    throw new Error('Use a dedicated supporthub-test bucket.');
  return loadStorageConfig({
    NODE_ENV: 'test',
    ATTACHMENTS_ENABLED: 'true',
    S3_ENDPOINT: env.TEST_S3_ENDPOINT!,
    S3_PUBLIC_ENDPOINT: env.TEST_S3_PUBLIC_ENDPOINT ?? env.TEST_S3_ENDPOINT!,
    S3_BUCKET: env.TEST_S3_BUCKET!,
    S3_ACCESS_KEY_ID: env.TEST_S3_ACCESS_KEY_ID!,
    S3_SECRET_ACCESS_KEY: env.TEST_S3_SECRET_ACCESS_KEY!,
    S3_REGION: env.TEST_S3_REGION ?? 'garage',
    S3_FORCE_PATH_STYLE: env.TEST_S3_FORCE_PATH_STYLE ?? 'true',
    ...(env.TEST_S3_SESSION_TOKEN ? { S3_SESSION_TOKEN: env.TEST_S3_SESSION_TOKEN } : {}),
  })!;
}

export function storageUnavailable(): AppError {
  return new AppError(
    'ATTACHMENT_STORAGE_UNAVAILABLE',
    503,
    'Armazenamento indisponível. Tente novamente.',
  );
}
