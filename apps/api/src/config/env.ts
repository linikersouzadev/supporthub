import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().max(65_535).default(3333),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  BODY_LIMIT: z.coerce.number().int().positive().max(10 * 1024 * 1024).default(1024 * 1024),
  WEB_ORIGIN: z.string().url(),
  APP_URL: z.string().url().optional(),
  DATABASE_URL: z.string().startsWith('postgresql://'),
  SESSION_COOKIE_NAME: z.string().min(1).default('supporthub_session'),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 90).default(24 * 7),
  INVITATION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 30).default(72),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().max(100).default(10),
  LOGIN_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().max(3600).default(60),
});

type ParsedConfig = z.infer<typeof envSchema>;
export type AppConfig = Omit<ParsedConfig, 'APP_URL'> & { APP_URL: string };

export class EnvironmentConfigurationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid environment configuration: ${issues.join('; ')}`);
    this.name = 'EnvironmentConfigurationError';
  }
}

export function loadConfig(input: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(input);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => {
      const path = issue.path.join('.') || 'environment';
      return `${path}: ${issue.message}`;
    });

    throw new EnvironmentConfigurationError(issues);
  }

  return { ...parsed.data, APP_URL: parsed.data.APP_URL ?? parsed.data.WEB_ORIGIN };
}
